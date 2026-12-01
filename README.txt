PLANHOME.CO - WEBSITE + APP
===========================

index.html  = landing page (scroll down -> "Try PlanHome")
app.html    = register / log in -> upload room photo -> shopping list
api/scan.js = server part that talks to Gemini (key stays secret)

It needs 3 free accounts: Supabase, Google AI Studio, Vercel.
Double-click index.html and select Try PlanHome for a sample shopping plan.
For the local demo with 3D, run start-local.bat with Node.js installed
and open the URL it prints.
Registering an account and scanning with AI require the deployed services (step 4).


1) SUPABASE (accounts + saved scans)
   - supabase.com -> New project.
   - SQL Editor -> paste supabase/schema.sql -> Run.
   - Authentication -> URL Configuration -> Site URL = https://planhome.co
     (or your vercel.app link at first).
   - Project Settings -> API: copy "Project URL" and "anon public" key
     into config.js.  Copy the "service_role" key for step 4 (keep it secret).

2) GEMINI KEY
   - aistudio.google.com/apikey -> Create API key. Keep it secret.

3) PHOTOS
   Save these in /images (jpg):
   hero-before.jpg, hero-after.jpg, step-1-snap.jpg,
   step-2-budget.jpg, step-3-see.jpg, step-4-install.jpg
   (Canva images I made, or the ones inside the Stitch .zip.)
   Missing photos show a beige box with the file name.

4) PUT IT ONLINE (Vercel)
   - vercel.com -> Add New -> Project -> upload/import this folder
     (easiest: push this folder to GitHub, then import it).
   - Settings -> Environment Variables, add:
       GEMINI_API_KEY            = your Gemini key
       SUPABASE_URL              = Project URL
       SUPABASE_ANON_KEY         = anon public key
       SUPABASE_SERVICE_ROLE_KEY = service_role key
   - Redeploy. Then Domains -> add planhome.co.

   Optional, for a real photo next to each 3D item:
       UNSPLASH_ACCESS_KEY       = free key from unsplash.com/developers
   (Without it, items show in 3D only.)

5) PUBLIC CONTACT
   - The contact, store, and installer links in index.html use hello@planhome.co.

Notes
- Each user gets 10 scans a day (change DAILY_SCAN_LIMIT on Vercel).
- Guests can scan without an account. At the end they see "Save my room";
  if they sign up, the plan is saved to their account.
  (Already ran schema.sql before? Run it again: it adds the "insert own scans" rule.)
- "Ask the stylist" uses /api/ask (same GEMINI_API_KEY). 30 questions a day per
  person (change DAILY_ASK_LIMIT on Vercel).
- Gemini model is "gemini-2.5-flash". If Google renames it, set
  GEMINI_MODEL on Vercel to the current one.
- Prices are AI estimates. Store buttons open a search, not a fixed product.
- 3D furniture models are free CC0 models from Poly Haven (polyhaven.com),
  loaded live. Before a big launch, download the ones in room3d.js (REAL list)
  and host them in your own folder, so the site does not depend on their server.
- Photos next to items are "similar look" photos from Unsplash, not the exact product.
  Real product photos need shops as partners.


REAL PRODUCT SEARCH (Dec 2026)
- /api/scan now searches for REAL products instead of generic estimates.
  Phase 1: Gemini analyzes the room photo and returns item briefs with size limits and max prices.
  Phase 2: For each item, Gemini uses google_search + url_context tools to find up to 5 real
  product pages sold in the user's city. Only shops matching the user's buyFrom preferences
  (store / online / bazaar / used) are considered. Known shops from STORES in api/_lib.js are preferred.
  Phase 3: Candidates must have HTTPS links, the requested currency, a numeric price within
  budget, and a reported in-stock status. Parseable widths and depths are checked for fit.
  Prices and availability come from the product search and can change at the shop.
  Phase 4: The API evaluates products and generic estimates together under the maximum budget,
  preferring combinations within the requested range. It can return fewer items or a total
  below the target minimum when the available options don't fit.
- Each real item has: product.url (product page), product.image (real photo), product.shop,
  product.price, product.sizeText, product.checkedAt (ISO date). Up to 2 alternatives are included.
- Frontend shows the date the price was reported for real items and "Estimate" for generics.
  Real items have a "View product" button and an "Other choices" row with alternatives.
- The 3D detail card shows the real product photo when available.
- Demo mode (#demo) includes sample real product data so the UI can be tested without API keys.
- Timeout: 20 s per item search, max 7 items searched in parallel. Total scan stays under 60 s.
- Fallback: if search fails or returns nothing, the old generic behaviour is preserved. The app never breaks.
- No direct scraping. Only Gemini google_search + url_context are used.


NEW (Nov 2026)
- 191 countries in the list. Shop lists ("Known") for 52 of them in api/_lib.js -> STORES.
  IKEA + Amazon links where they sell. Everywhere else, shops come from the AI's live web
  search and are marked "AI found".
  To add checked shops for a country, add it to STORES in api/_lib.js.
- "Make my room photo": AI puts the plan into the user's own photo (api/after.js).
  Uses model gemini-2.5-flash-image. Image output usually needs billing on the Gemini key.
  Limit: DAILY_AFTER_LIMIT (default 5 per person per day).
- "Swap" on each item: 2 other choices (api/swap.js). Limit: DAILY_SWAP_LIMIT (default 40).
- "Share plan": the whole plan is packed into the link itself. Nothing is stored on a server.

NEW: REAL 3D PRODUCT MODELS (Tripo image-to-3D, Nov 2026)
- Each suggested item with a real product photo is turned into a real 3D model by the
  Tripo image-to-3D API and swapped into the 3D room in place of the simple box shape.
  Boxes show first (instant), real models replace them when ready — the site never waits
  or breaks because of it.
- New route: api/model3d.js.  POST { imageUrl } starts (or reuses) a Tripo task;
  GET ?key=... returns { status, glbUrl }. All Tripo calls are server-side only.
  Endpoints used (Tripo API v3):
      POST https://openapi.tripo3d.ai/v3/generation/image-to-model   (input: image URL,
      model v3.1-20260211, texture + PBR, face_limit 30000 for web-friendly files)
      GET  https://openapi.tripo3d.ai/v3/tasks/{task_id}             (status + output.model_url)
- Cache: one model per product, ever (product_key = shop domain + product path, or a
  hash of the image URL; derived on the server, never trusted from the browser).
  Storage choice:
      Primary  - Supabase: models3d table (supabase/schema.sql) + 'room-3d-models'
                 Storage bucket for the GLB files (public read, server-only write).
      Fallback - Vercel Blob (models/{key}.glb + tasks/{key}.txt + failed/{key} markers)
                 when BLOB_READ_WRITE_TOKEN is set and Supabase is not.
      Neither  - the route answers { status: "skipped" } and the site keeps boxes.
  When Tripo finishes, the GLB is copied into our own storage (Tripo links expire).
- Caps and safety:
      TRIPO_DAILY_LIMIT   default 50 new models per day (over the cap: "skipped")
      max 8 new models per scan, max 3 requests in flight in the browser
      max 20 POSTs per IP per hour (overLimit helper)
      GLB files over 15 MB are never loaded in the browser (the box stays)
      only https:// image URLs, no data:/http:/private addresses
      failed tasks are not retried for 24 hours
- Kill switch: without TRIPO_API_KEY the site behaves exactly as before (boxes only).
- Demo mode (#demo) never calls Tripo.

Env vars to add on Vercel for 3D models (Settings -> Environment Variables):
    TRIPO_API_KEY        = your key from the Tripo dashboard (platform.tripo3d.ai)
    TRIPO_DAILY_LIMIT    = optional, default 50
    BLOB_READ_WRITE_TOKEN= only if you use the Vercel Blob fallback
  Already-run schema? Run supabase/schema.sql again: it adds the models3d table
  and the room-3d-models storage bucket.

CHECKING THE SHOP LISTS
- Checked with web search in Nov 2026: most of Azerbaijan, Georgia, Kazakhstan and UAE,
  plus Trendyol, Hepsiburada, Masko and Modoko in Türkiye.
- Everything else was written from memory of big, well-known chains. Most are right,
  but shops close or rename. Give the Traycer task below to check them.

NEW: ADVANCED 3D & PROJECT TOOLS (Nov 2026)
- Free 3D Orbit: Drag background to orbit 360° around the room; scroll wheel/pinch to zoom in and out.
- Camera Views: One-click toggle between 3D Isometric and 2D Top-down floor plan view.
- 1-Meter Floor Grid: Measurement grid on floor shows exact scale and walking clearance.
- Day & Night Lighting: Switch between bright daylight and warm evening glow (lamps emit real point light).
- Floor Materials: Toggle between Light Oak, Dark Walnut, Herringbone Parquet, and Stone Tile.
- Rotate Furniture: Select any piece and press R (or click Rotate ↻) to turn it 45°/90°.
- Fullscreen 3D: Expand 3D room to full screen for immersive inspection.
- 1-Click CSV Export: Download spreadsheet with items, categories, dimensions, prices, stores, and links.
- Visual Budget Split: Dynamic category percentage pills (Seating, Lighting, Textiles, Decor).
- Fixed Supabase RLS update policy for room renaming.
