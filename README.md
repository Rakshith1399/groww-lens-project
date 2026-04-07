# GrowwLens

Upload a CAMS mutual fund PDF → parse it → view your portfolio.

---

## Project Structure

```
growwlens/
├── backend/
│   ├── main.py           ← FastAPI app (API routes)
│   ├── parser.py         ← Your CAMS parsing logic
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── .env              ← API URL config
│   └── src/
│       ├── main.jsx
│       └── App.jsx
└── netlify.toml          ← Netlify deployment config
```

---

## Running Locally

### Prerequisites
- Python 3.10+
- Node.js 18+

---

### Step 1 — Backend

```bash
cd backend

# Create virtual environment
python -m venv venv

# Activate (Windows)
venv\Scripts\activate
# Activate (Mac/Linux)
# source venv/bin/activate

# Install dependencies
pip install -r requirements.txt

# Start the server
uvicorn main:app --reload --port 8000
```

Backend runs at: http://localhost:8000
API docs at:     http://localhost:8000/docs  ← FastAPI auto-generates this

---

### Step 2 — Frontend

Open a second terminal:

```bash
cd frontend

# Install dependencies (first time only)
npm install

# Start dev server
npm run dev
```

Frontend runs at: http://localhost:3000

---

### Step 3 — Use it

1. Open http://localhost:3000
2. Drop your CAMS PDF
3. Enter your PAN as password (if PDF is password protected)
4. View your parsed portfolio

---

## Deployment

### Backend → Render (free tier)

1. Push your project to GitHub
2. Go to https://render.com → New → Web Service
3. Connect your GitHub repo
4. Set these values:
   - Root Directory:  `backend`
   - Build Command:   `pip install -r requirements.txt`
   - Start Command:   `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - Instance Type:   Free
5. Deploy — note your Render URL e.g. https://growwlens-api.onrender.com

### Frontend → Netlify

1. Go to https://netlify.com → Add New Site → Import from Git
2. Connect your GitHub repo
3. Netlify auto-reads netlify.toml — no manual config needed
4. Set Environment Variable:
   - Key:   VITE_API_URL
   - Value: https://growwlens-api.onrender.com   ← your Render URL
5. Deploy

---

## Environment Variables

| Variable       | Where        | Value (local)           | Value (prod)                          |
|----------------|--------------|-------------------------|---------------------------------------|
| VITE_API_URL   | frontend/.env| http://localhost:8000   | https://your-backend.onrender.com     |

---

## Assumptions

- parser.py contains the full CAMS parsing logic (parse_cams_pdf + enrich_with_amfi)
- CAMS PDF is password protected with PAN in uppercase
- Render free tier sleeps after 15 min inactivity — first request after sleep takes ~30s
- AMFI enrichment adds ~1s per unique fund due to API rate limiting
