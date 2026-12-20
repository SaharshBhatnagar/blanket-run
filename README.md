# BlanketRun — Atomic Winter Relief Dispatch on AWS



**BlanketRun** is a real-time winter relief coordination platform built for the **WeMakeDevs x AWS Winter Hacks** hackathon. It solves the two hardest failure points in last-mile winter relief across Delhi-NCR: multiple volunteers racing to claim the same donation pack, and shelters filling up while volunteers are already in transit.



- **Live App:** https://blanket-run.saharshbhatnagar.app

- **Demo Video (1:56, 1080p):** https://www.youtube.com/watch?v=lfphIMpNmTY

- **Region:** AWS `ap-south-1` (Asia Pacific — Mumbai)



---



## Problem Statement



During severe winter nights, relief coordination across donation hubs and night shelters breaks down in two critical ways:

1. **Double-Claims:** Multiple volunteers attempt to claim the exact same donation pack simultaneously, causing wasted trips and conflicting assignments.

2. **Stale Shelter Demand:** A shelter reaches full capacity while a volunteer is already on the road, leaving packs stranded or inaccurately marked as delivered.



**BlanketRun** eliminates both issues with DynamoDB conditional writes, atomic transactions, 2-step mid-route rerouting, and 4-digit Shelter Desk OTP handover verification.



---



## AWS Architecture (`ap-south-1`)



BlanketRun is deployed end-to-end on serverless AWS infrastructure:



- **AWS Amplify Hosting:** Serves the React + TypeScript frontend over HTTPS on a custom subdomain (`blanket-run.saharshbhatnagar.app`).

- **AWS Lambda (Node.js 24) & Amazon API Gateway (HTTP API):** Serverless REST backend handling claims, reroutes, OTP issuance, verified deliveries, demand updates, and demo resets.

- **Amazon DynamoDB (`blanket-run-backend-table`):** On-demand single-table design (`PK`/`SK`) enforcing optimistic concurrency control and atomic multi-item transactions (`TransactWriteCommand`).

- **AWS SAM & GitHub Actions:** Infrastructure-as-code and automated CI/CD pipeline for backend deployments.



---



## Core Features



### 1. Atomic Duplicate-Claim Protection (`Claim Guard`)

- Uses DynamoDB conditional versioning so only one volunteer can claim a ready pack at a time.

- Includes a built-in **Simultaneous Claim Test** (triggered by 3-tapping the `Claim Guard` pill) that fires 10 concurrent volunteer requests against the same pack: strictly **1 succeeds (`HTTP 200`)** and **9 duplicates are blocked (`HTTP 409`)**.



### 2. Mid-Route Shelter Full Detection & 2-Step Rerouting

- Shelter coordinators on the **Shelter Desk** can mark a shelter full (`0` needed) at any time.

- Active routes heading to that shelter immediately turn red (`REROUTE NEEDED`) on the **Delhi-NCR Relief Corridor** map.

- Volunteers click **Confirm & Reroute** (`HTTP 409` guard) and choose the best-fit alternate shelter via **Reroute Here** (`HTTP 200`), keeping the pack **On the Way** without falsely marking it delivered.



### 3. 4-Digit Shelter Desk OTP Handover & Strict Stock Conservation

- Delivery confirmation requires a 4-digit handover OTP generated exclusively on the **Shelter Desk** (never exposed in Volunteer mode or the Activity drawer).

- An incorrect OTP is rejected with **`HTTP 403`**.

- Entering the matching OTP executes an atomic DynamoDB transaction (`HTTP 200`), delivering the pack, updating shelter need, and strictly conserving total donated inventory (`at hubs + on the way + delivered = 105 donated`).



### 4. Exact Shelter Stepper & 4-Second Live Sync

- Coordinators can adjust shelter demand by single units (`-` / `+`) or type an exact number.

- Silent 4-second polling keeps **Volunteer** and **Shelter Desk** tabs synchronized automatically.

- Every claim, blocked duplicate, reroute, OTP issuance, and verified delivery is recorded in the **Live Activity** audit drawer.



---



## Quick Verification Guide for Judges



1. Open **https://blanket-run.saharshbhatnagar.app** (loads in Dark Mode on a clean seeded board: `105 donated · 105 at hubs · 0 on the way · 0 delivered · 102 still needed`).

2. **Test Concurrency:** 3-tap the **Claim Guard** pill in the header and click **Simulate 10 Volunteers Claiming** to verify `1` claimed (`200`) and `9` blocked (`409`).

3. **Test Mid-Route Reroute:** Switch to **Shelter Desk**, click **Mark Full** on the target shelter, return to **Volunteer → On the Way**, click **Confirm & Reroute**, and select **Reroute Here**.

4. **Test OTP Handover:** On **Shelter Desk**, click **Generate OTP** for the incoming pack. Return to **Volunteer**, test an invalid code (`403`), then enter the matching 4-digit OTP (`200`) and verify stock conservation.

5. **Reset State:** Click the **Reset Demo** icon in the top-right header anytime to restore the clean seed state.



---



## Local Development



### Prerequisites

- Node.js 20+ (Node.js 24 recommended)

- AWS SAM CLI (for backend deployment)



### Frontend

```bash

cd frontend

npm install

npm run dev

```



### Backend

```bash

cd backend

npm install

npm run build

```



---



## AI & External Tools Disclosure



In accordance with **WeMakeDevs x AWS Winter Hacks** guidelines, the following tools were used during development and demo production:

- **AI Coding Assistants:** Google Gemini and Google Antigravity (architecture planning, code assistance, debugging, and live verification).

- **Demo Video Production:** Playwright (automated 1080p browser capture), Microsoft Edge Neural TTS (`edge-tts`), and FFmpeg (audio/video assembly).