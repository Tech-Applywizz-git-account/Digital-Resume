/** Only generated backend output: prevent deleted legacy modules surviving a build. */
import {rmSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
rmSync(fileURLToPath(new URL('../dist/',import.meta.url)),{recursive:true,force:true});
