# Portfolio chat inbox

This initial design describes bot and lead alerts. The later human support feature is documented in the project README. Visitors choosing human support can send new messages to the studio on WhatsApp and receive quoted text replies on the website.

A visitor submits a question on the website. The service stores the message in MongoDB, grouped by anonymous browser session. The owner reads messages and available assistant replies in the authenticated admin inbox. The UI explains that submitted messages are saved.

WhatsApp receives only a fixed inbox alert after the write succeeds. Never include message text, session identifiers, URLs, recordings, history or visitor contact details. QR linking stays in the operator's private terminal. An unlinked account must not interrupt chat. See README.md for setup.
