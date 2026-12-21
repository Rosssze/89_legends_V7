# How to Put "89" Online & Invite Friends (Free, No Experience Needed)

Your **"89"** project is configured as a **single-server multiplayer app**: one free Node.js service hosts both the casino UI and the real-time Socket.IO multiplayer rooms.

## Step 1: Upload Your Folder to GitHub
1. Create a free account at [github.com](https://github.com) and create a new repository (for example, `card-game-89`).
2. Upload the contents of your `card-game-89` folder to that repository (either via GitHub's web upload button or `git push`).

## Step 2: Deploy Free on Render (2 Minutes)
1. Sign up free at [render.com](https://render.com) with your GitHub account.
2. Click **New + → Web Service** (or **Blueprint**, which automatically reads `render.yaml`).
3. Select your `card-game-89` repository and confirm these settings:
   - **Build Command:** `npm install && npm run build`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
4. Click **Create Web Service**. After ~1 minute, Render gives you a live public URL such as:
   `https://card-game-89.onrender.com`

## Step 3: Invite Your Friends!
1. Open your live link on your phone or computer.
2. Enter your name and click **Create Private Room**.
3. Click **Copy Invite Link** and text it to up to 9 friends (WhatsApp, iMessage, Messenger, etc.).
4. When friends tap the link, their Room Code is filled in automatically — they type their name, tap **Join Room**, and appear at your live table immediately!
5. As Host, you can assign who is **Banker (莊)**, optionally click **+ Add AI Bot** to fill extra seats, and click **Start Match**.

*(Tip: On Render's free tier, the server sleeps after 15 minutes of inactivity and wakes up automatically in ~20–30 seconds when the first person opens the link.)*
