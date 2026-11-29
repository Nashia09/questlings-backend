# Questlings — backend

Express + MongoDB API for **Questlings**, an after-school activity booking app.
It serves lessons, teachers and lesson artwork, saves orders, and reports how many spaces each lesson has sold.

- Node.js + Express 5
- MongoDB Atlas via the **native MongoDB Node driver** (no Mongoose)
- Deployed on Render

## Links

- Express.js app (this repository): https://github.com/Nashia09/questlings-backend
- All lessons on render.com: https://m01146739-questlings.onrender.com/lessons
- Vue.js app: https://github.com/Nashia09/questlings-frontend (live at https://nashia09.github.io/questlings-frontend/)

## Run it locally

```bash
npm install
cp .env.example .env     # then paste your Atlas connection string into MONGODB_URI
npm run seed             # resets lessons, teachers and orders to the starting catalogue
npm run dev              # restarts on file changes; use `npm start` in production
npm run make-admin -- you@example.com   # give an existing account the admin role
npm run export           # every collection → exports/*.json (for the submission)
```

If connecting to Atlas fails with `querySrv EBADRESP`, your network's DNS is struggling with
Atlas's address lookup: add `DNS_SERVERS=1.1.1.1,8.8.8.8` to `.env` (or in front of the command).

The API runs on <http://localhost:3000>.

**Postman:** import `postman/Questlings.postman_collection.json` (Import → Files). It has every route in
12 folders, starting with the ones the brief asks for (GET /lessons, POST /orders, PUT /lessons/:id).
`baseUrl` points at Render; change it to `http://localhost:3000` for the local server. Run the requests
in order: scripts save `lessonId`, `orderId` and `token` for the ones after them, and each request has
tests. "Reset lesson to how it was" undoes the demo's edits.

| Variable          | Meaning                                                              |
| ----------------- | -------------------------------------------------------------------- |
| `MONGODB_URI`     | Atlas connection string                                              |
| `DB_NAME`         | Database name (default `questlings`)                                 |
| `PORT`            | Port to listen on (Render sets this itself)                          |
| `ALLOWED_ORIGINS` | Comma-separated sites allowed to call the API, or `*` for any origin |
| `AUTH_SECRET`     | Long random string that signs login tokens (required)                |
| `STRIPE_SECRET_KEY` | Stripe **test** key (`sk_test_…`); payments are off while empty    |
| `ANTHROPIC_API_KEY` | Claude API key for the assistant; optional (built-in rules without it) |
| `ANTHROPIC_MODEL` | Claude model for the assistant (default `claude-opus-5-5`)           |

## Middleware

Every request passes through these in order (see `src/app.js`):

1. **Logger** (`src/middleware/logger.js`) prints method, URL, status, time taken and the JSON body to the console. Phone numbers are masked.
2. **CORS** (`src/middleware/cors.js`) lets the GitHub Pages site call the API on Render.
3. **`express.json()`** parses JSON request bodies.
4. **Static images** (`src/middleware/images.js`): `express.static` sends files from `public/images`. If the file doesn't exist, the next middleware returns `404 { "error": "Image not found" }`.
5. **Routes**, then a JSON 404 for unknown routes and a JSON error handler (see below).

## Bad routes and errors

Every error is JSON (never Express's default HTML page), and the logger tags it so it stands out:

| Request | Answer | Log tag |
| --- | --- | --- |
| A path that doesn't exist, e.g. `GET /lesson` | `404 {"error": "No route for GET /lesson", "hint": "GET / lists every route this API has"}` | `[unknown route]` |
| A real path with the wrong method, e.g. `DELETE /lessons` | `405` with an `Allow: GET` header and `{"error": …, "allowed": ["GET"]}` | `[method not allowed]` |
| A missing image, e.g. `GET /images/nope.png` | `404 {"error": "Image not found", "image": "nope.png"}` | `[missing image]` |
| A malformed id, e.g. `GET /lessons/123` | `400 {"error": "lesson id must be a 24-character MongoDB id"}` | |
| An id that doesn't exist | `404 {"error": "Lesson not found"}` | |
| Broken JSON in the body | `400 {"error": "The request body is not valid JSON"}` | |
| Signed out / not an admin | `401` / `403` | |
| An unexpected crash | `500 {"error": "Something went wrong on the server"}`; the details go to the server log only | |

How it's built (`src/middleware/errors.js`):
- **`methodNotAllowed(...methods)`**: each router ends with `router.all(path, methodNotAllowed('GET', 'PUT'))` for its paths. `all` matches any method, and it comes after the real handlers, so it only runs when the method was wrong.
- **`notFound`**: the last route in `app.js`, reached only when nothing else matched.
- **`errorHandler`**: Express's four-argument error middleware. `HttpError`s keep their message and status; anything else becomes a 500.
- They set `res.locals.logNote`, which the logger adds to the end of the line, e.g. `GET /lesson → 404 (1 ms) [unknown route]`.

## Routes

| Method | Route                     | Purpose                                                                 |
| ------ | ------------------------- | ----------------------------------------------------------------------- |
| GET    | `/lessons`                | All lessons                                                             |
| GET    | `/lessons?search=hendon`  | Backend search across title, topic, location, price and space           |
| GET    | `/lessons?teacherId=<id>` | One teacher's lessons                                                   |
| GET    | `/lessons?world=inventor` | One skill world (filters can be combined)                               |
| GET    | `/lessons/:id`            | One lesson                                                              |
| GET    | `/lessons/:id/related`    | Up to 3 related classes with a reason (personal when signed in)         |
| PUT    | `/lessons/:id`            | Set any editable attribute to a new value, e.g. `{ "space": 3 }`        |
| GET    | `/teachers`               | All teachers                                                            |
| POST   | `/orders`                 | Save an order (status `pending`)                                        |
| PUT    | `/orders/:id`             | Change an order's status, e.g. `{ "status": "confirmed" }`              |
| GET    | `/enrolment/:lessonid`    | Total spaces purchased for a lesson across confirmed orders             |
| GET    | `/images/:file`           | Lesson and teacher artwork (`/images/teachers/maya-patel.svg`)          |
| POST   | `/auth/register`          | Create a parent account `{ name, email, password }` → `{ token, user }`  |
| POST   | `/auth/login`             | Sign in `{ email, password }` → `{ token, user }`                       |
| GET    | `/auth/me`                | The signed-in parent (send `Authorization: Bearer <token>`)             |
| GET    | `/account/orders`         | The signed-in parent's confirmed bookings, newest first                 |
| POST   | `/account/orders/claim`   | Add a guest booking to the account `{ reference, phone }`               |
| PUT    | `/account/profile`        | Save onboarding answers `{ children, stops, maxPrice }`                  |
| GET    | `/account/streak`         | Weekly booking streak: current, best, last 8 weeks, badges              |
| GET    | `/account/recommendations`| Classes picked for each child from the profile, plus a Quest Plan        |
| GET    | `/admin/overview`         | Admin: totals, how full each class is, interests, recent bookings        |
| GET    | `/admin/orders?status=&q=`| Admin: bookings filtered by status, searched by name, phone, reference or class |
| PUT    | `/admin/orders/:id/cancel`| Admin: cancel a booking; a confirmed one gives its spaces back           |
| POST   | `/admin/lessons`          | Admin: add a class (every field required)                               |
| PUT    | `/admin/lessons/:id`      | Admin: edit a class                                                     |
| GET    | `/assistant`              | Whether the assistant is using Claude: `{ "ai": true }`                 |
| POST   | `/assistant`              | Ask the assistant: `{ "message": "football in Hendon under £25" }`      |

### Search

`price` and `space` are stored as numbers, so the search compares their text form with `$toString` + `$regexMatch`. Searching `3` therefore finds £35, £30 and any lesson with 3 spaces. User input is escaped before it is turned into a regular expression, and a leading `£` is ignored.

### Updating a lesson

`PUT /lessons/:id` accepts any mix of `title`, `topic`, `location`, `description`, `price`, `space`, `world`, `image` and `teacherId`, each set to its **new value**. It is not an increment/decrement endpoint. Unknown fields such as `_id` are rejected with 400.

## Data model

**lessons**: `title`, `topic` (shown as the subject), `location`, `price` (number), `space` (remaining spaces, number), `world`, `description`, `image`, `teacherId`

**teachers**: `firstName`, `lastName`, `bio`, `avatar`

**orders**: `name`, `phone` (string, so leading zeros are kept), `items: [{ lessonId, title, price, quantity }]`, `total`, `status`, `createdAt`

The brief uses several words for the same field. This is how they map:

| Brief says                        | Stored as |
| --------------------------------- | --------- |
| subject / topic                   | `topic`   |
| spaces / space / availability     | `space`   |
| enrolment ("purchased slots")     | sum of `items.quantity` in confirmed orders |

## Accounts

Accounts are optional; guest checkout works exactly as the brief describes.

- Passwords are hashed with **scrypt** (Node's built-in `crypto`), each with its own random salt. Only the hash is stored.
- Signing in returns a **signed token** (`payload.signature`, HMAC-SHA256 with `AUTH_SECRET`, valid for 7 days). The site sends it as `Authorization: Bearer <token>`; `optionalAuth` checks it on every request.
- An order placed while signed in is saved with the parent's `userId`, so it appears in `GET /account/orders`.
- A booking made as a guest can be added later with `POST /account/orders/claim`: the 6-character reference from the confirmation **and** the phone number on the booking must both match, and the booking must not belong to anyone yet.
- Sign-in and sign-up are limited to 20 attempts per visitor every 15 minutes, and claims to 10, so passwords and references can't be guessed by brute force. Wrong email and wrong password get the same message, so emails can't be probed.

## Admin

Admins are ordinary accounts with `role: "admin"`, set with `npm run make-admin -- email`. There is
no API route that changes a role, so nobody can make themselves an admin from the website.
Every `/admin` route runs `requireAdmin`: 401 when signed out, 403 for a parent.

- **Overview** uses aggregation pipelines: spaces sold and revenue per class (`$unwind` the items of confirmed orders, `$group` by lesson), totals and the paid share, and what children enjoy (`$unwind` onboarding profiles). A class's capacity is its spaces left plus the spaces sold.
- **Cancelling** sets the status first, in one `findOneAndUpdate` that skips cancelled bookings, then returns the spaces with `$inc`. So a booking can never give its spaces back twice, even if cancel is pressed twice.
- **Classes** are added and edited with the same validation as `PUT /lessons/:id`. (That public route stays open because the brief's checkout uses it to update spaces.)

## Streaks

`src/streaks.js` counts the weeks in a row (Monday to Sunday, **London time**, so a booking late on
Sunday night counts for that week) in which a parent has a confirmed booking. The streak stays
alive during the current week until it ends without a booking. Badges come at 2, 4, 8 and 12 weeks.
The site shows it on My bookings and next to the parent's name; the assistant answers "what's my streak?".

## Related classes

`GET /lessons/:id/related` scores the other classes with spaces: the parent's family enjoys that
topic (+4, signed in only), same skill world (+3), same guide (+2), same stop (+1). It returns the
top three with a reason, e.g. "Same skill world · Also with Maya".

## Onboarding and personal picks

After signing up, parents answer four short questions. `PUT /account/profile` saves them on the user:

```json
{ "children": [{ "name": "Ada", "interests": ["Robotics", "Art"], "notes": "loves slime" }],
  "stops": ["Hendon"], "maxPrice": 30 }
```

Interests and stops are checked against the topics and locations that really exist in the lessons collection, so nothing made-up can be saved. Names are optional.

`GET /account/recommendations` (`src/assistant/personal.js`) works out, for each child: the classes in the topics they enjoy, plus topics found in the "anything else?" note ("slime" → Science, using the assistant's interest words). Classes at the parent's stops come first, then cheaper ones. Classes over the price limit or with no spaces are left out, and a note says why an interest has no pick ("Little Robot Builders is £35, above your £30 limit"). With two or more children, the Quest Planner adds one class each with the fewest stops.

The assistant uses the profile too: a signed-in parent asking "what do you recommend for my kids?" gets these picks.

## The assistant (`POST /assistant`)

The site's voice and text assistant. The browser turns speech into text; this route works out
what was meant and answers from the **lessons it has just read from MongoDB**.

```json
{ "message": "Plan for my two kids: Ada loves robots and Sam loves drums, under £70",
  "lastLessonIds": ["…"], "hasPlan": false, "history": [{ "role": "user", "text": "…" }] }
```

The answer is `{ reply, action, results, plan, source }`:

- `reply`: one or two sentences, read aloud by the site.
- `action`: what the site should do, e.g. `{ "type": "navigate", "target": "cart" }`, `{ "type": "add", "lessonIds": […] }`, `{ "type": "sort", "by": "price", "order": "desc" }`, `{ "type": "theme", "theme": "light" }`.
- `results`: recommended lessons, each with a `reason`.
- `plan`: a **Quest Plan** (one class per child), with the real total, budget check and the stops it uses.
- `source`: `rules` or `claude`.

How a message is understood (`src/assistant/`):

1. **Plain commands** (`rules.js`) are answered at once with patterns: "take me to my cart", "add the second one", "dark mode", "sort by price". `lastLessonIds` lets "the second one" refer to the last results shown.
2. **Requests** go to **Claude** (`claude.js`) when `ANTHROPIC_API_KEY` is set. Claude is called with `fetch` and must answer through one tool (`respond`), so it returns data, not free text. Every lesson id it names is checked against the database; unknown ids and fully booked classes are dropped.
3. Without a key (or if Claude fails), the **built-in matcher** (`interests.js`, `matching.js`) reads interests ("lego" → Robotics, "drums" → Music), stops, price limits, teachers and worlds from the sentence and ranks the real lessons.

**Quest Planner** (`planner.js`): for several children, Claude or the rules only say what each child likes. The planner then tries every combination of their best classes and picks the one that keeps to the budget, has enough spaces (twins in one class need two), and keeps the school run short: as few stops as possible, close together on the Golders Green → Colindale line. The spoken total is worked out from that plan, never taken from the AI.

The route is rate-limited to 20 requests a minute per visitor (`src/middleware/rate-limit.js`) to protect the Claude API bill. Messages are limited to 500 characters.

## Paying online (Stripe test mode)

`POST /payments/checkout` (signed in) creates a Stripe Checkout page for a confirmed booking and
returns its address; `GET /payments/verify` checks the result when Stripe sends the parent back,
and marks the booking paid. Only `sk_test_` keys are accepted, so no real money can move. Until
`STRIPE_SECRET_KEY` is set, both answer 503 with "Payments are not set up yet", which the site shows
as is. Test card: 4242 4242 4242 4242, any future date, any CVC.

## Checkout flow and its limits

The brief asks the frontend to send a POST for the order and a PUT for each lesson's spaces. Those are separate requests, so the order is tracked by status:

1. `POST /orders` checks the name, phone, lesson ids and quantities. It also checks there are still enough spaces, then saves the order as **pending**.
2. The frontend sends `PUT /lessons/:id` with each lesson's new `space` value.
3. When every PUT has succeeded, the frontend sends `PUT /orders/:id` with `{ "status": "confirmed" }`.

Only **confirmed** orders count towards enrolment. If step 2 fails, the order stays pending and the frontend shows an error instead of a success message.

This is **not an atomic booking system**. If two people book the last space at the same moment, both checks in step 1 can pass. A production system would decrement spaces on the server inside a transaction.

## Deploying to Render

The service is described in `render.yaml` (a Render Blueprint), so its address includes the
student number: **https://m01146739-questlings.onrender.com**.

1. In Atlas: Network Access → allow `0.0.0.0/0` (Render's addresses change).
2. On Render: **New → Blueprint**, pick this repository. Render reads `render.yaml`: Node web
   service `m01146739-questlings`, build `npm ci`, start `npm start`, health check `/lessons`.
3. When asked, paste the Atlas connection string into `MONGODB_URI` (ending `…&w=majority`, nothing after it).
   `AUTH_SECRET` is generated for you; `DB_NAME` and `ALLOWED_ORIGINS` (the GitHub Pages site) are set.
4. Seed Atlas once from your own machine: `MONGODB_URI='mongodb+srv://…' npm run seed`.
5. Optional, in the service's Environment tab: `STRIPE_SECRET_KEY` (test key) and `ANTHROPIC_API_KEY`.

The free plan sleeps after 15 minutes without requests; the first request then takes up to a
minute. Open `/lessons` a minute before a demo to wake it.
