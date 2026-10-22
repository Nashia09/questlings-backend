# Questlings — backend

Express + MongoDB API for **Questlings**, an after-school activity booking app.
It serves lessons, teachers and lesson artwork, saves orders, and reports how many spaces each lesson has sold.

- Node.js + Express 5
- MongoDB Atlas via the **native MongoDB Node driver** (no Mongoose)
- Deployed on Render

## Run it locally

```bash
npm install
cp .env.example .env     # then paste your Atlas connection string into MONGODB_URI
npm run seed             # resets lessons, teachers and orders to the starting catalogue
npm run dev              # restarts on file changes; use `npm start` in production
```

The API runs on <http://localhost:3000>. Import `postman/Questlings.postman_collection.json` into Postman to try every route.

| Variable          | Meaning                                                              |
| ----------------- | -------------------------------------------------------------------- |
| `MONGODB_URI`     | Atlas connection string                                              |
| `DB_NAME`         | Database name (default `questlings`)                                 |
| `PORT`            | Port to listen on (Render sets this itself)                          |
| `ALLOWED_ORIGINS` | Comma-separated sites allowed to call the API, or `*` for any origin |

## Middleware

Every request passes through these in order (see `src/app.js`):

1. **Logger** (`src/middleware/logger.js`) prints method, URL, status, time taken and the JSON body to the console. Phone numbers are masked.
2. **CORS** (`src/middleware/cors.js`) lets the GitHub Pages site call the API on Render.
3. **`express.json()`** parses JSON request bodies.
4. **Static images** (`src/middleware/images.js`): `express.static` sends files from `public/images`. If the file doesn't exist, the next middleware returns `404 { "error": "Image not found" }`.
5. **Routes**, then a JSON 404 for unknown routes and a JSON error handler.

## Routes

| Method | Route                     | Purpose                                                                 |
| ------ | ------------------------- | ----------------------------------------------------------------------- |
| GET    | `/lessons`                | All lessons                                                             |
| GET    | `/lessons?search=hendon`  | Backend search across title, topic, location, price and space           |
| GET    | `/lessons?teacherId=<id>` | One teacher's lessons                                                   |
| GET    | `/lessons?world=inventor` | One skill world (filters can be combined)                               |
| GET    | `/lessons/:id`            | One lesson                                                              |
| PUT    | `/lessons/:id`            | Set any editable attribute to a new value, e.g. `{ "space": 3 }`        |
| GET    | `/teachers`               | All teachers                                                            |
| POST   | `/orders`                 | Save an order (status `pending`)                                        |
| PUT    | `/orders/:id`             | Change an order's status, e.g. `{ "status": "confirmed" }`              |
| GET    | `/enrolment/:lessonid`    | Total spaces purchased for a lesson across confirmed orders             |
| GET    | `/images/:file`           | Lesson and teacher artwork (`/images/teachers/maya-patel.svg`)          |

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

## Checkout flow and its limits

The brief asks the frontend to send a POST for the order and a PUT for each lesson's spaces. Those are separate requests, so the order is tracked by status:

1. `POST /orders` checks the name, phone, lesson ids and quantities. It also checks there are still enough spaces, then saves the order as **pending**.
2. The frontend sends `PUT /lessons/:id` with each lesson's new `space` value.
3. When every PUT has succeeded, the frontend sends `PUT /orders/:id` with `{ "status": "confirmed" }`.

Only **confirmed** orders count towards enrolment. If step 2 fails, the order stays pending and the frontend shows an error instead of a success message.

This is **not an atomic booking system**. If two people book the last space at the same moment, both checks in step 1 can pass. A production system would decrement spaces on the server inside a transaction.

## Deploying to Render

1. Push this repository to GitHub.
2. On Render, create a **Web Service** from the repository: build command `npm install`, start command `npm start`.
3. Add the environment variables `MONGODB_URI`, `DB_NAME` and `ALLOWED_ORIGINS`, setting the last one to your GitHub Pages address.
4. In Atlas, allow network access from Render (Network Access → `0.0.0.0/0` for coursework).
5. Run `npm run seed` once from your own machine with the Atlas URI in `.env`.
