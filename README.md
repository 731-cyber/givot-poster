# מחולל פוסטרים – גבעות נדל"ן

אתר סטטי (HTML/CSS/JS), בלי שרת ובלי build. כל העיבוד קורה בדפדפן, והתמונות לא נשלחות לשום מקום.

## העלאה ל-Vercel
1. מעלים את התיקייה ל-GitHub ומייבאים ב-Vercel (Framework: Other, בלי Build Command), או
2. מהתיקייה: `npx vercel --prod`

## קבצים
- `index.html` – הממשק
- `style.css` – עיצוב
- `app.js` – כל הלוגיקה (מידות, בדיקת רזולוציה, ייצוא, הנחיות דפוס)
- `vendor/jspdf.umd.min.js` – ספריית ה-PDF (מקומית, לא תלויה ב-CDN)
