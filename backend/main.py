"""
GrowwLens Backend — FastAPI
POST /upload  → accepts CAMS PDF, runs parser, returns enriched JSON
"""

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import tempfile
import os

from parser import parse_cams_pdf, enrich_with_amfi

app = FastAPI()

# ── CORS ──────────────────────────────────────────────────────────────────────
# During local dev, React runs on localhost:3000
# On Netlify, replace * with your actual Netlify URL e.g. https://growwlens.netlify.app
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],          # tighten this after deployment
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {"status": "GrowwLens API is running"}


@app.post("/upload")
async def upload(
    file: UploadFile = File(...),
    password: str = Form(default="")
):
    # Validate file type
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are accepted.")

    # Save uploaded file to a temp location
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        contents = await file.read()
        tmp.write(contents)
        tmp_path = tmp.name

    try:
        pwd = password.strip().upper() or None

        # Step 1: Parse the CAMS PDF
        transactions = parse_cams_pdf(tmp_path, password=pwd)

        if not transactions:
            raise HTTPException(
                status_code=422,
                detail="No transactions found. Check your PDF or password."
            )

        # Step 2: Enrich with AMFI category data
        transactions = enrich_with_amfi(transactions)

        return {"count": len(transactions), "transactions": transactions}

    except HTTPException:
        raise

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

    finally:
        # Always clean up the temp file
        os.unlink(tmp_path)