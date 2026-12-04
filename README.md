# Church Website (church-site-v2)

Purple-and-white church website with a notice board, sermons, prayer requests, likes and comments,
and a password-protected admin dashboard. Runs on your laptop for testing and on Render for everyone else.

## Folder map

```
church-site-v2/
  package.json
  .gitignore
  README.md
  app.js
  lib/
    database.js
    security.js
    api.js
  tools/
    setup-database.js
    add-admin.js
  pages/
    admin-panel.html
  public/
    index.html            home page (edit About and Contact text here)
    notices.html          notice board page
    sermons.html          sermons page
    prayer.html           prayer request page
    site.css
    site.js
    images/
      church/             put your church photos here (see below)
    panel/
      sign-in.html
      sign-in.js
      panel.css
      panel.js
```

The folders `data/` and `uploads/` are created automatically. Never create them by hand.

## Church photos for the backgrounds

1. Create the folders `public/images/church/` (inside `public`, make `images`, inside it make `church`).
2. Put your photos there and name them exactly: `church-1.jpg`, `church-2.jpg`, `church-3.jpg` ... (up to `church-12.jpg`).
3. Numbers must have no gaps. The photos rotate as the home page slideshow and also appear faintly behind the sections.
4. Use JPG files, ideally under 500 KB each, so the site loads fast on phones.

## Run on your laptop

1. `npm install`
2. `npm run setup-db`
3. `npm run add-admin` (the first account is automatically the Super Admin)
4. `npm start`
5. Open http://localhost:3000 and sign in at http://localhost:3000/panel

## Put it on Render (free tier)

Render runs the site on its own servers, so your laptop can be off. You send Render your code through GitHub.

1. Make a free account on github.com and create a new **private** repository.
2. Upload the whole `church-site-v2` folder to it (the `.gitignore` keeps `node_modules`, `data` and `uploads` out).
3. Make a free account on render.com, click **New +**, then **Web Service**, and connect that repository.
4. Fill in:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
5. Under **Environment**, add these settings:

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `NODE_VERSION` | `20` |
| `ADMIN_USERNAME` | the Super Admin username you want |
| `ADMIN_PASSWORD` | a strong password, at least 10 characters |
| `ADMIN_FULL_NAME` | the Super Admin's full name |
| `CHALLENGE_SECRET` | any long random text |
| `VISITOR_SALT` | any other long random text |

6. Under **Advanced**, set **Health Check Path** to `/healthz`.
7. Click **Create Web Service**. When it says Live, open the link Render gives you and send it to members.
8. Sign in at `YOUR-LINK/panel` with the `ADMIN_USERNAME` and `ADMIN_PASSWORD` you set.

### Important things about the free tier

- **Data can reset.** Render's free disk is wiped when the site restarts or you deploy again. Announcements, notices, comments, sermons and uploaded photos can disappear. Your Super Admin is created again automatically from the settings above.
- **The site sleeps** after about 15 minutes with no visitors. The first visit afterwards takes up to a minute to load.
- To keep data permanently, you would need a paid Render disk later (set `DATA_DIR` and `UPLOADS_DIR` to the disk folder).
- Your church photos in `public/images/church/` are part of your code, so they are NOT lost on reset.
- Never put the passwords in the code or in GitHub. Only type them into Render's Environment settings.

## Roles

| Role | Can manage |
| --- | --- |
| Super Admin | all ministries, activity log, prayer requests |
| Evangelist Admin | evangelist, general, prayer requests |
| Youth Admin | youth |
| Men's Admin | men, fathers |
| Women's Admin | women, mothers |
| Sunday School Admin | sunday_school |

Any admin can post notices, announcements, photos, sermons, verses and events for their own ministries,
and delete visitor comments on those ministries. Run `npm run add-admin` on your laptop to add admins.
On Render (free), only the Super Admin from the settings exists.

## Troubleshooting

- **No colours or broken page:** make sure `site.css` and `site.js` are directly inside `public/`, then press Ctrl+F5.
- **PowerShell says "running scripts is disabled":** run once: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`
- **"Port 3000 is already being used":** close the other terminal running the server.
- **Slideshow does not show:** check the photo names are exactly `church-1.jpg`, `church-2.jpg` and so on, inside `public/images/church/`.
- **Too many wrong attempts at sign-in:** wait the minutes shown, or restart the server.
- **Render says the build failed:** open the Logs tab and look for the red error. Check `NODE_VERSION` is `20`.