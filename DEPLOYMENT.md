# Deployment Guide

AI Future Home runs with **zero paid API keys** out of the box and upgrades automatically when `GROQ_API_KEY` or `VITE_GOOGLE_MAPS_KEY` is provided.

## 1. Local Production via Docker Compose
```bash
docker compose up --build
```
- Web UI: `http://localhost:8080`
- API + Swagger: `http://localhost:4000/api/docs`

## 2. Database: MongoDB Atlas (Free M0)
1. Create a free M0 cluster in MongoDB Atlas.
2. Add a database user and allow network access (`0.0.0.0/0` for Render free tier).
3. Copy the SRV connection string into `MONGODB_URI`.

## 3. Backend: Render (`render.yaml`)
1. Push the repository to GitHub.
2. In Render, choose **New -> Blueprint** and select the repo (`render.yaml` is auto-detected).
3. Set environment variables:
   - `MONGODB_URI` = your Atlas SRV URI
   - `CLIENT_ORIGIN` = your Vercel URL (e.g. `https://ai-future-home.vercel.app`)
   - `GROQ_API_KEY` = optional Groq key (leave blank for offline rule engine)
4. Deploy and verify `https://<your-render-app>.onrender.com/api/health`.

## 4. Frontend: Vercel (`vercel.json`)
1. Import the repo in Vercel (`vercel.json` configures `npm run build -w @aih/web` and `apps/web/dist`).
2. Add environment variable:
   - `VITE_API_URL` = `https://<your-render-app>.onrender.com`
3. Deploy and visit the Vercel URL!
