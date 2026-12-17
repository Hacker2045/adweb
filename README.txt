GetBoostly

Local development:
- Install dependencies: npm install
- Run tests: npm test
- Run the Vercel development server: npx vercel dev
- Use Node.js 22.
- The site can be installed from supported mobile and desktop browsers as a
  PWA. Public leaderboard data and YouTube profile details are saved locally
  for faster display; live updates and payments still require an internet
  connection.
- Instagram profile photos are optional, resized to at most 512 by 512 pixels
  and 150 KB, and saved to MongoDB after capture. Unpaid uploads expire after
  7 days.
- Set MONGODB_URI, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and
  RAZORPAY_WEBHOOK_SECRET in a local .env.local file. MONGODB_DB is optional.
- Set YOUTUBE_API_KEY to enable YouTube channel profile photos.
- Use Razorpay test-mode keys for development. Never put keys in source control
  or share them in chat.

Vercel deployment:
- Add getboostly.in under the Vercel project's Settings > Domains. Configure
  the DNS records Vercel displays at the domain registrar and wait for domain
  verification before using the custom URL.
- Add MONGODB_URI in the Vercel project's Environment Variables.
- MONGODB_DB can optionally be set to "rankvia" (the default).
- Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET using keys from the same
  Razorpay mode (test or live).
- Add RAZORPAY_WEBHOOK_SECRET from the Razorpay webhook configuration.
- To show YouTube channel photos, create a Google Cloud project, enable
  YouTube Data API v3, create an API key restricted to that API, and add it as
  the Vercel Production environment variable YOUTUBE_API_KEY. The key stays
  server-side and must not be added to the website or shared in chat.
- Keep PAYMENTS_ENABLED unset or set to "false" until test payments pass and
  the no-refund terms and legal pages are reviewed. Set it to "true" only when
  you intentionally enable the matching Razorpay mode.
- Configure the Razorpay webhook URL as
  https://getboostly.in/api/razorpay-webhook after the custom domain is
  verified; enable the payment.captured event and use the webhook secret for
  the same Razorpay mode.
- Redeploy after changing environment variables. Keep all credentials out of
  source control and chat.

MongoDB Compass is a database client, not the database server. Use the same
MongoDB Atlas connection string in Compass to inspect the shared database.
The existing MongoDB database name remains "rankvia" to preserve current data.

The open leaderboard checks for new entries every 5 seconds and pauses checks
while its browser tab is hidden. Background refreshes do not increment visits.

Razorpay creates each order on the server. A leaderboard entry is written only
after the payment signature and provider payment status are verified, and the
payment is captured. The payment.captured webhook also records completed
payments if the customer closes the checkout before the browser callback.
Checkout uses the mode associated with the configured Razorpay API keys:
test-mode keys create test payments, and live-mode keys create real payments.

Existing records without a verified Razorpay payment are labeled DEMO and are
excluded from ranks, totals, categories, and activity. They are retained in the
database and displayed separately.

Verified payments that share an Instagram ID or YouTube handle are grouped
under the earliest profile, and their amounts are added together for ranking.
YouTube channel photos and channel names are loaded through the YouTube Data
API and cached in MongoDB for 24 hours.

Before accepting live payments, test the full flow with Razorpay test keys,
publish and review the no-refund policy, and have the Terms and Privacy pages
reviewed. Razorpay Checkout displays the payment methods enabled for the
merchant account.
