# Dapur Zyra — Vercel-ready website

This is a static-site deployment package for Vercel. It preserves the full Dapur Zyra recipe collection and existing design in `index.html`.

## Deploy to Vercel
1. Upload this folder to a GitHub repository (or import the repo in Vercel).
2. In Vercel, choose **New Project** and import the repository.
3. Framework preset: **Other**; Build Command: leave empty; Output Directory: `.`.
4. Deploy. Vercel will provide a public HTTPS website URL to share with Zyra.

## Recipe photo buttons
The Add/Edit Menu form now has separate **Choose from Gallery** and **Take Photo** buttons. Gallery opens the device's image picker; Take Photo requests the mobile camera using `capture=environment`. Camera availability depends on the phone/browser and HTTPS (Vercel provides HTTPS). Selected images show a preview before saving.

## Current storage limitation
This version still saves recipes in each browser's local storage. Deploying to Vercel makes the website link public, but does not automatically make recipe edits/photos sync between different phones. For cross-device shared updates, connect a Supabase database and storage bucket (with admin authentication) as a next backend step.
