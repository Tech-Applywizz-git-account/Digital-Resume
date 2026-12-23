# RDS certificate deployment fix

The backend now includes the public AWS Ohio regional CA bundle, used automatically only when DATABASE_URL targets an exact .us-east-2.rds.amazonaws.com hostname and no explicit DATABASE_CA_CERT is provided. TLS and hostname verification remain enabled. Explicit CA configuration still takes precedence for other trust setups.

After deploying this fix, remove DATABASE_CA_CERT from the backend Production environment so an invalid/truncated value cannot override the bundle. Keep DATABASE_SSL_MODE=verify-full and the existing runtime DATABASE_URL. Redeploy with those environment changes. No DATABASE_CA_CERT_BASE64 is needed.

The new default was tested against the actual RDS runtime account in production verification mode without a supplied CA; TLS succeeded. Seven focused certificate/transaction tests and the backend build passed. This does not establish the current Vercel DATABASE_URL or CA contents; deployed login must be retested after rollout.

Public certificate source: https://truststore.pki.rds.amazonaws.com/us-east-2/us-east-2-bundle.pem. Refresh the bundled public trust material if AWS changes the regional roots. Do not disable certificate verification to work around configuration errors.
