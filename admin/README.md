# Portfolio admin panel

The panel is served by the existing Vite app at `/admin`; it does not need a separate dev server or port.

## Source layout

- `src/pages/AdminApp.jsx` — admin shell, dashboard sections, and state orchestration.
- `src/components/` — reusable controls, icons, modal, and sign-in view.
- `src/config/adminContent.js` — section navigation and empty content models.
- `src/services/adminApi.js` — authenticated API requests and key validation.
- `src/styles/admin.css` — desktop, tablet, and mobile layouts.

Set a private `ADMIN_API_KEY` in the ignored root `.env` or `server/.env`, then restart the API services. The key is kept in the current browser tab session only.

## Homepage portrait

In the panel, open **Site stats** and use **Upload photo** in the Homepage portrait card. The homepage header's **Upload photo** control does the same. On the public site, the first upload asks for the admin key; it is reused for the rest of that browser tab's session. The image file is hosted by Cloudinary and its URL is saved in MongoDB as `hero_image_url`, so the homepage restores it after refresh. The admin panel can restore the default portrait.
