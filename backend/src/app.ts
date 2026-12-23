/**
 * Express Application Factory
 *
 * Creates and configures the Express app with all middleware.
 * Does NOT start listening — that's the responsibility of index.ts.
 */
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { requestId } from './middleware/requestId.js';
import { requestLogger } from './middleware/requestLogger.js';
import { rateLimit } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { apiRouter } from './routes/index.js';
import { environment } from './config/environment.js';
import { isAllowedAuthOrigin } from './middleware/customSession.js';
import {developmentAssetValues} from './services/storage/developmentAssetUrls.js';

export function createApp(): express.Application {
    const app = express();
    app.set('trust proxy',environment.trustedProxyCidrs.length ? environment.trustedProxyCidrs : false);

    // ── Global Middleware ──────────────────────────────────────────
    app.use(helmet());
    app.use(compression());
    app.use(cors({
        origin(origin, callback) {
            // Credentialed responses require exact origins; '*' must never reflect arbitrary sites.
            if (!origin || isAllowedAuthOrigin(origin,environment.corsOrigins)) {
                callback(null, true);
                return;
            }
            callback(null, false);
        },
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'x-admin-email', 'X-Admin-Email', 'X-CI-Submission-Id', 'X-CSRF-Token'],
        exposedHeaders: ['X-Request-Id'],
        credentials: true,
    }));
    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true }));

    // ── Request Tracking ───────────────────────────────────────────
    app.use(requestId);
    app.use(requestLogger);

    // ── Rate Limiting ──────────────────────────────────────────────
    app.use(rateLimit);

    if(environment.nodeEnv==='development'&&environment.s3AssetSourceBaseUrl){
        app.use((_req,res,next)=>{
            const json=res.json.bind(res);
            res.json=body=>json(developmentAssetValues(body,environment.s3AssetSourceBaseUrl,environment.s3AssetBaseUrl));
            next();
        });
    }

    // ── Health Check ───────────────────────────────────────────────
    app.get('/health', (_req, res) => {
        res.status(200).json({
            success: true,
            data: {
                status: 'healthy',
                timestamp: new Date().toISOString(),
                uptime: process.uptime(),
            },
        });
    });

    // ── Static Assets (Logo, Branding) ────────────────────────────
    const logoCandidatePaths = [
        path.resolve(process.cwd(), '../public/logo2.jpg'),
        path.resolve(process.cwd(), '../logo2.jpg'),
        path.resolve(process.cwd(), 'public/logo2.jpg'),
    ];
    app.get('/logo2.jpg', (_req, res) => {
        for (const candidate of logoCandidatePaths) {
            if (fs.existsSync(candidate)) {
                res.setHeader('Content-Type', 'image/jpeg');
                res.setHeader('Cache-Control', 'public, max-age=86400');
                return res.sendFile(candidate);
            }
        }
        res.status(404).end();
    });

    // ── API Routes ─────────────────────────────────────────────────
    app.use('/api', apiRouter);

    // ── 404 Handler ────────────────────────────────────────────────
    app.use((_req, res) => {
        res.status(404).json({
            success: false,
            error: {
                code: 'NOT_FOUND',
                message: 'The requested resource was not found',
            },
        });
    });

    // ── Error Handler ──────────────────────────────────────────────
    app.use(errorHandler);

    return app;
}
