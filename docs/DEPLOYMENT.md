# Cloud Run Deployment Guide (`port.human.tech`)

This guide covers building, deploying, mapping, and verifying the **Sovereign Agent Port** public demonstrator on **Google Cloud Run**.

> **Deployment Scope Distinction:** This runbook deploys the stateless, zero-secret public demonstrator (`port.human.tech`) for executive briefings, procurement reviews, and interactive protocol walkthroughs. For isolated per-country or per-agency domestic VPC deployments backed by an agency HSM/KMS and append-only audit database, see [`deploy/single-tenant/DEPLOYMENT.md`](../deploy/single-tenant/DEPLOYMENT.md).

---

## 1. Architecture & Runtime Contract

- **Zero External Dependencies & Zero Secrets Required:** The demonstrator runs on standard Node.js 24 ESM with no external npm packages, no database, and no required credentials or environment secrets. Ephemeral Ed25519 demonstration signing keys are generated in memory at startup.
- **Hardened Multi-Stage Container ([`Dockerfile`](../Dockerfile)):**
  - Pinned `node:24.23.0-alpine` base image across both `builder` and `runtime` stages.
  - Strips all test suites in the `builder` stage and copies only production runtime files into `runtime`.
  - Runs strictly as an unprivileged non-root system user (`portuser`, UID `10001`, `/sbin/nologin`) with `NODE_ENV=production`.
- **Cloud Run Network Binding:**
  - `demo/server.mjs` binds `0.0.0.0` (overridable via `SOVEREIGN_HOST`) and listens on `process.env.PORT || 3000`.
  - Exposes a fast, secret-free liveness and readiness probe at `GET /healthz` returning `HTTP 200` with `{ "ok": true, "service": "sovereign-agent-port", ... }`.
- **Target Cloud Run Profile:**
  - Service name: `sovereign-agent-port`
  - Region: `europe-west1`
  - Custom domain: `port.human.tech`
  - Scaling: `min-instances=0`, `max-instances=4`
  - Access: `--allow-unauthenticated` (public institutional demonstrator)

---

## 2. Local Container Build & Verification

Verify the multi-stage container locally before deploying:

```bash
docker build -t sovereign-agent-port:local .

docker run --rm -p 3000:3000 -e PORT=3000 sovereign-agent-port:local
```

In a second terminal, confirm health and static console delivery:

```bash
curl -fsS http://127.0.0.1:3000/healthz
curl -fsS http://127.0.0.1:3000/api/health
curl -fsSI http://127.0.0.1:3000/
```

To verify Cloud Run's default port override (`PORT=8080`):

```bash
docker run --rm -p 8080:8080 -e PORT=8080 sovereign-agent-port:local
curl -fsS http://127.0.0.1:8080/healthz
```

---

## 3. Deploying to Google Cloud Run

[`deploy/cloud-run.sh`](../deploy/cloud-run.sh) is **strictly dry-run by default**. Running it without `--apply` prints the exact `gcloud` commands and exits `0` without mutating any cloud resources.

### 3.1 Preview the Deployment Plan (Dry-Run)

```bash
./deploy/cloud-run.sh --project <YOUR_GCP_PROJECT_ID>
```

The script prints:
- The exact `gcloud run deploy` invocation targeting `europe-west1`, `min-instances=0`, `max-instances=4`, `--port=3000`, `--allow-unauthenticated`, and zero secret flags.
- The custom domain mapping command for `port.human.tech`.
- The post-deployment `/healthz` smoke check command.

### 3.2 Execute the Deployment (`--apply`)

Authenticate with an authorized GCP deployment identity and run with `--apply`:

```bash
gcloud auth login
GCP_PROJECT=<YOUR_GCP_PROJECT_ID> ./deploy/cloud-run.sh --apply
```

To deploy a pre-built Artifact Registry image instead of building from source:

```bash
GCP_PROJECT=<YOUR_GCP_PROJECT_ID> \
IMAGE_URI="europe-west1-docker.pkg.dev/<YOUR_GCP_PROJECT_ID>/sovereign-port/sovereign-agent-port:<TAG>" \
./deploy/cloud-run.sh --apply
```

Retrieve the generated Cloud Run service URL:

```bash
SERVICE_URL="$(gcloud run services describe sovereign-agent-port \
  --project=<YOUR_GCP_PROJECT_ID> \
  --region=europe-west1 \
  --format='value(status.url)')"
echo "${SERVICE_URL}"
```

---

## 4. Custom Domain Mapping & TLS Verification (`port.human.tech`)

Cloud Run provisions and renews a Google-managed TLS certificate automatically once the custom domain mapping and DNS record are in place.

### 4.1 Create the Domain Mapping

Ensure the base domain `human.tech` is verified in Google Search Console for the deploying principal, then map `port.human.tech`:

```bash
gcloud beta run domain-mappings create \
  --project=<YOUR_GCP_PROJECT_ID> \
  --region=europe-west1 \
  --service=sovereign-agent-port \
  --domain=port.human.tech
```

### 4.2 Inspect Required DNS Records

```bash
gcloud beta run domain-mappings describe \
  --project=<YOUR_GCP_PROJECT_ID> \
  --region=europe-west1 \
  --domain=port.human.tech
```

Create the returned `CNAME` record (typically `port.human.tech -> ghs.googlehosted.com.`) in the authoritative DNS zone for `human.tech`.

### 4.3 Verify DNS Propagation & Managed TLS Certificate

1. **Check DNS resolution:**

   ```bash
   dig +short CNAME port.human.tech
   dig +short A port.human.tech
   ```

2. **Confirm Cloud Run reports `CertificateProvisioned=True` and `Ready=True`:**

   ```bash
   gcloud beta run domain-mappings describe \
     --project=<YOUR_GCP_PROJECT_ID> \
     --region=europe-west1 \
     --domain=port.human.tech \
     --format='yaml(status.conditions)'
   ```

3. **Inspect the served TLS certificate chain and validity window:**

   ```bash
   openssl s_client -servername port.human.tech -connect port.human.tech:443 </dev/null 2>/dev/null \
     | openssl x509 -noout -subject -issuer -dates
   ```

4. **Confirm HTTPS responds cleanly with zero certificate errors:**

   ```bash
   curl -fsSI https://port.human.tech/healthz
   ```

---

## 5. Health & Smoke Checks

Run these checks against `${SERVICE_URL}` immediately after deployment and against `https://port.human.tech` once TLS provisioning completes.

### 5.1 Fast Liveness / Readiness Probe (`GET /healthz`)

```bash
curl -fsS https://port.human.tech/healthz
```

Expected response (`HTTP 200`, `Cache-Control: no-store`, zero secrets):

```json
{
  "ok": true,
  "service": "sovereign-agent-port",
  "version": "1.0.0",
  "portId": "sovereign-port-public-demo-01",
  "jurisdiction": "SG",
  "uptimeSeconds": 12,
  "timestamp": "2026-12-03T12:00:00.000Z"
}
```

### 5.2 Demonstrator Metadata & Static Console

```bash
# Port identity & trust directory metadata
curl -fsS https://port.human.tech/api/health

# Interactive web console HTML
curl -fsS https://port.human.tech/ | grep -q "Sovereign Agent Port Demonstrator" && echo "UI OK"
```

### 5.3 End-to-End API Smoke Checks

```bash
# 1. Verify Programmable TAP Customs schedules load cleanly
curl -fsS https://port.human.tech/api/customs/policies | grep -q "BARBADOS-PORT-01" && echo "Customs policies OK"

# 2. Execute the 3 flagship customs & tariff scenarios
curl -fsS -X POST https://port.human.tech/api/customs/scenarios/run \
  -H "Content-Type: application/json" \
  -d '{"scenario":"all","policyId":"BARBADOS-PORT-01"}' \
  | grep -q '"cleared": true' && echo "Customs scenarios OK"

# 3. Issue a bounded demo mandate and verify HTTP 201
curl -fsS -o /dev/null -w "%{http_code}\n" -X POST https://port.human.tech/api/mandates \
  -H "Content-Type: application/json" \
  -d '{"spendCeilingUsd":50,"ttlSeconds":3600}'
```

---

## 6. Rollback & Revision Management

List recent revisions:

```bash
gcloud run revisions list \
  --project=<YOUR_GCP_PROJECT_ID> \
  --region=europe-west1 \
  --service=sovereign-agent-port
```

Route 100% of traffic back to a prior verified revision:

```bash
gcloud run services update-traffic sovereign-agent-port \
  --project=<YOUR_GCP_PROJECT_ID> \
  --region=europe-west1 \
  --to-revisions=<PREVIOUS_REVISION_NAME>=100
```
