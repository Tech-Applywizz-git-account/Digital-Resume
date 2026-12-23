import {logger} from '../../logger/index.js';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { compare as bcryptCompare } from 'bcryptjs';
import { AuthRepository } from '../../repositories/auth.repository.js';
import { AppError, ConflictError, ForbiddenError, RateLimitError, UnauthorizedError, ValidationError } from '../../types/errors.js';

const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve,reject) => {
    scrypt(password,salt,64,{ N:32768,r:8,p:1,maxmem:64*1024*1024 },(error,key) => error ? reject(error) : resolve(key));
});
export async function hashAuthPassword(password: string) {
    const salt=randomBytes(16); const key=await derive(password,salt);
    return `scrypt$32768$8$1$${salt.toString('hex')}$${key.toString('hex')}`;
}
async function verify(password: string, hash: string, algorithm: string) {
    if (algorithm==='bcrypt') {
        if (!/^\$2[aby]\$(0[4-9]|1[0-4])\$[./A-Za-z0-9]{53}$/.test(hash)) return false;
        return bcryptCompare(password,hash.replace(/^\$2y\$/,'$2b$'));
    }
    if (algorithm!=='scrypt' || !/^scrypt\$32768\$8\$1\$[a-f0-9]{32}\$[a-f0-9]{128}$/.test(hash)) return false;
    const parts=hash.split('$');
    return timingSafeEqual(await derive(password,Buffer.from(parts[4],'hex')),Buffer.from(parts[5],'hex'));
}
let dummyHash: Promise<string> | undefined;
export class CustomAuthService {
    constructor(private readonly repository: AuthRepository, private readonly delivery?: { sendPasswordReset(email: string, token: string): Promise<void> },private readonly onLogin?:(token:string)=>Promise<void>) {}
    async createAccount(actorRoles: string[], input: { email: string; password: string }) {
        if (!actorRoles.some(role => ['admin','super_admin'].includes(role))) throw new ForbiddenError();
        const email=typeof input.email==='string' ? input.email.trim().toLowerCase() : '';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254 || typeof input.password!=='string' || input.password.length<12 || input.password.length>128) {
            throw new ValidationError({ message:'Provide a valid email and a password of 12–128 characters.' });
        }
        try { return await this.repository.createAccount(randomUUID(),email,await hashAuthPassword(input.password)); }
        catch(error) {
            if ((error as { code?:string }).code==='23505') throw new ConflictError('This account already exists.');
            throw error;
        }
    }
    async login(rawEmail: string, password: string, ip: string) {
        const invalid=() => new UnauthorizedError('Invalid email or password.');
        const email=typeof rawEmail==='string' ? rawEmail.trim().toLowerCase() : '';
        if (!email || email.length>254 || typeof password!=='string' || !password || Buffer.byteLength(password)>1024) throw invalid();
        if (!await this.repository.takeAttempt(digest(`ip:${ip}`),30) || !await this.repository.takeAttempt(digest(`email:${email}`),10)) throw new RateLimitError();
        const user=await this.repository.findLogin(email);
        dummyHash ??= hashAuthPassword('Not-a-real-account-password');
        const valid=await verify(password,user?.password_hash ?? await dummyHash,user?.hash_algorithm ?? 'scrypt');
        if (!user || !valid) throw invalid();
        const token=randomBytes(32).toString('base64url');
        // Legacy bcrypt truncates at 72 bytes; do not bind a previously ignored suffix during rehash.
        const upgrade=user.hash_algorithm==='bcrypt' && Buffer.byteLength(password)<=72 ? await hashAuthPassword(password) : undefined;
        let identity=await this.repository.createSession(user.id,user.password_hash,digest(token),upgrade);
        if (!identity && upgrade) {
            // Another correct first login may have upgraded the same hash while this one verified it.
            // Reverify the current credential; never bypass a concurrent reset or account restriction.
            const current=await this.repository.findLogin(email);
            if (current?.id===user.id && await verify(password,current.password_hash,current.hash_algorithm)) {
                identity=await this.repository.createSession(current.id,current.password_hash,digest(token));
            }
        }
        if (!identity) throw invalid();
        if(this.onLogin){try{await this.onLogin(token);}catch{logger.warn('Login activity could not be updated; verify users schema and runtime grants');}}
        return { user:identity,token };
    }
    async authenticate(token: string) {
        return /^[A-Za-z0-9_-]{43}$/.test(token) ? this.repository.session(digest(token)) : null;
    }
    async logout(token: string) {
        if (/^[A-Za-z0-9_-]{43}$/.test(token)) await this.repository.revoke(digest(token));
    }
    async changePassword(token:string,currentPassword:string,password:string,ip:string) {
        const identity=await this.authenticate(token);
        if(!identity)throw new UnauthorizedError();
        if(typeof currentPassword!=='string'||!currentPassword||Buffer.byteLength(currentPassword)>1024)throw new AppError(422,'CURRENT_PASSWORD_INCORRECT','Current password is incorrect.');
        if(typeof password!=='string'||password.length<8||password.length>128)throw new ValidationError({message:'Password must contain 8–128 characters.'});
        if(!await this.repository.takeAttempt(digest(`change:${identity.id}:${ip}`),5))throw new RateLimitError();
        const current=await this.repository.findLogin(identity.email);
        if(!current || current.id!==identity.id || !await verify(currentPassword,current.password_hash,current.hash_algorithm))throw new AppError(422,'CURRENT_PASSWORD_INCORRECT','Current password is incorrect.');
        if(!await this.repository.changePassword(identity.id,current.password_hash,await hashAuthPassword(password)))throw new UnauthorizedError('Account changed; sign in again.');
        return {success:true};
    }
    async requestPasswordReset(rawEmail: string, ip: string) {
        if (!this.delivery) throw new AppError(503,'EMAIL_NOT_CONFIGURED','Password recovery is not configured.');
        const email=typeof rawEmail==='string' ? rawEmail.trim().toLowerCase() : '';
        if (email.length>254) throw new ValidationError({ message:'Invalid email.' });
        if (!await this.repository.takeAttempt(digest(`reset-ip:${ip}`),20) || !await this.repository.takeAttempt(digest(`reset-email:${email}`),3)) throw new RateLimitError();
        const token=randomBytes(32).toString('base64url');
        const user=await this.repository.issueReset(email,digest(token));
        if (user) {
            // Delivery failures do not reveal whether the supplied account exists.
            try { await this.delivery.sendPasswordReset(user.email,token); } catch { /* Retry issues a fresh action token. */ }
        }
        return { success:true };
    }
    async resetPassword(token: string, password: string) {
        if (typeof password!=='string' || password.length<8 || password.length>128) throw new ValidationError({ message:'Password must contain 8–128 characters.' });
        if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedError('Invalid or expired reset link.');
        if (!await this.repository.consumeReset(digest(token),await hashAuthPassword(password))) throw new UnauthorizedError('Invalid or expired reset link.');
        return { success:true };
    }
}
