import { ObjectId } from 'mongodb';
import { HttpError } from './errors.js';

export const WORLDS = ['inventor', 'creator', 'rhythm', 'champion', 'discovery'];

// pending: order saved, lesson spaces not yet updated.
// confirmed: the frontend updated every lesson's spaces, so the booking is complete.
export const ORDER_STATUSES = ['pending', 'confirmed', 'cancelled'];
export const COMPLETED_STATUSES = ['confirmed'];

// Checkout rules from the brief: name is letters only, phone is digits only.
export const NAME_PATTERN = /^[A-Za-z]+$/;
export const PHONE_PATTERN = /^[0-9]+$/;

const TEXT_FIELDS = { title: 80, topic: 40, location: 40, description: 240 };
const IMAGE_PATTERN = /^[\w-]+\.(svg|png|jpe?g|webp)$/;
const EDITABLE_LESSON_FIELDS = [...Object.keys(TEXT_FIELDS), 'price', 'space', 'world', 'image', 'teacherId'];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseObjectId(value, label = 'id') {
  if (typeof value !== 'string' || !/^[a-f\d]{24}$/i.test(value)) {
    throw new HttpError(400, `${label} must be a 24-character MongoDB id`);
  }
  return new ObjectId(value);
}

// PUT /lessons/:id accepts any mix of editable fields, each set to its new value.
export function validateLessonUpdate(body) {
  if (!isPlainObject(body) || Object.keys(body).length === 0) {
    throw new HttpError(400, `Send a JSON object with at least one of: ${EDITABLE_LESSON_FIELDS.join(', ')}`);
  }

  const unknown = Object.keys(body).filter((key) => !EDITABLE_LESSON_FIELDS.includes(key));
  if (unknown.length) {
    throw new HttpError(400, `These fields cannot be updated: ${unknown.join(', ')}`);
  }

  const changes = {};

  for (const [field, maxLength] of Object.entries(TEXT_FIELDS)) {
    if (!(field in body)) continue;
    const value = typeof body[field] === 'string' ? body[field].trim() : '';
    if (!value || value.length > maxLength) {
      throw new HttpError(400, `${field} must be text between 1 and ${maxLength} characters`);
    }
    changes[field] = value;
  }

  if ('price' in body) {
    if (typeof body.price !== 'number' || !Number.isFinite(body.price) || body.price < 0 || body.price > 1000) {
      throw new HttpError(400, 'price must be a number from 0 to 1000');
    }
    changes.price = Math.round(body.price * 100) / 100;
  }

  if ('space' in body) {
    if (!Number.isInteger(body.space) || body.space < 0 || body.space > 100) {
      throw new HttpError(400, 'space must be a whole number from 0 to 100');
    }
    changes.space = body.space;
  }

  if ('world' in body) {
    if (!WORLDS.includes(body.world)) {
      throw new HttpError(400, `world must be one of: ${WORLDS.join(', ')}`);
    }
    changes.world = body.world;
  }

  if ('image' in body) {
    if (typeof body.image !== 'string' || !IMAGE_PATTERN.test(body.image)) {
      throw new HttpError(400, 'image must be a file name such as robot.svg');
    }
    changes.image = body.image;
  }

  if ('teacherId' in body) {
    changes.teacherId = parseObjectId(body.teacherId, 'teacherId');
  }

  return changes;
}

// POST /admin/lessons: a whole new lesson, so every field is required.
export function validateNewLesson(body) {
  const missing = EDITABLE_LESSON_FIELDS.filter((field) => !isPlainObject(body) || !(field in body));
  if (missing.length) throw new HttpError(400, `A new class needs: ${missing.join(', ')}`);
  return validateLessonUpdate(body);
}

// POST /orders: { name, phone, items: [{ lessonId, quantity }] }
export function validateOrder(body) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send the order as a JSON object');

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const errors = {};

  if (!NAME_PATTERN.test(name) || name.length > 50) errors.name = 'Name must be letters only';
  if (!PHONE_PATTERN.test(phone) || phone.length > 15) errors.phone = 'Phone must be digits only, sent as a string';
  if (!Array.isArray(body.items) || body.items.length === 0) errors.items = 'Add at least one lesson';

  if (Object.keys(errors).length) {
    throw new HttpError(400, 'Please check the order details', errors);
  }

  const seen = new Set();
  const items = body.items.map((item, index) => {
    const lessonId = parseObjectId(item?.lessonId, `items[${index}].lessonId`);
    if (seen.has(lessonId.toString())) {
      throw new HttpError(400, 'List each lesson once and use quantity for extra spaces');
    }
    seen.add(lessonId.toString());

    if (!Number.isInteger(item.quantity) || item.quantity < 1) {
      throw new HttpError(400, `items[${index}].quantity must be a whole number of at least 1`);
    }
    return { lessonId, quantity: item.quantity };
  });

  return { name, phone, items };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readEmail(body) {
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  return EMAIL_PATTERN.test(email) && email.length <= 254 ? email : null;
}

// POST /auth/register: { name, email, password }
export function validateRegistration(body) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send your details as a JSON object');

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = readEmail(body);
  const password = typeof body.password === 'string' ? body.password : '';
  const errors = {};

  if (!name || name.length > 60) errors.name = 'Enter your name';
  if (!email) errors.email = 'Enter a valid email address';
  if (password.length < 8 || password.length > 128) errors.password = 'Use at least 8 characters';

  if (Object.keys(errors).length) throw new HttpError(400, 'Please check your details', errors);
  return { name, email, password };
}

// POST /auth/login: { email, password }
export function validateLogin(body) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send your details as a JSON object');
  const email = readEmail(body);
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) throw new HttpError(400, 'Enter your email and password');
  return { email, password };
}

export function validateOrderStatus(body) {
  if (!isPlainObject(body) || !ORDER_STATUSES.includes(body.status)) {
    throw new HttpError(400, `status must be one of: ${ORDER_STATUSES.join(', ')}`);
  }
  return body.status;
}

// PUT /account/profile, from onboarding:
// { children: [{ name, interests: [topic], notes }], stops: [stop], maxPrice: number | null }
// topics and stops are the ones that exist in the lessons, so nothing made-up can be saved.
const CHILD_NAME_PATTERN = /^[A-Za-z][A-Za-z' -]{0,29}$/;

export function validateProfile(body, { topics, stops }) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send the profile as a JSON object');
  const errors = {};

  const children = Array.isArray(body.children) ? body.children.slice(0, 5) : [];
  if (children.length < 1 || children.length > 4) errors.children = 'Add between 1 and 4 children';

  const cleanChildren = children.map((child, i) => {
    const name = typeof child?.name === 'string' ? child.name.trim() : '';
    if (name && !CHILD_NAME_PATTERN.test(name)) errors[`children[${i}].name`] = 'Names can use letters, spaces, hyphens and apostrophes';
    const interests = Array.isArray(child?.interests) ? [...new Set(child.interests)] : [];
    if (!interests.length || interests.some((topic) => !topics.includes(topic))) {
      errors[`children[${i}].interests`] = 'Choose at least one interest from the list';
    }
    const notes = typeof child?.notes === 'string' ? child.notes.trim().slice(0, 200) : '';
    return { name: name || null, interests, notes };
  });

  const chosenStops = Array.isArray(body.stops) ? [...new Set(body.stops)] : [];
  if (chosenStops.some((stop) => !stops.includes(stop))) errors.stops = 'Choose stops from the list';

  let maxPrice = null;
  if (body.maxPrice !== null && body.maxPrice !== undefined) {
    if (typeof body.maxPrice !== 'number' || !Number.isFinite(body.maxPrice) || body.maxPrice <= 0 || body.maxPrice > 1000) {
      errors.maxPrice = 'maxPrice must be a number of pounds, or null for any price';
    } else {
      maxPrice = body.maxPrice;
    }
  }

  if (Object.keys(errors).length) throw new HttpError(400, 'Please check the onboarding details', errors);
  return { children: cleanChildren, stops: chosenStops, maxPrice };
}

// POST /account/orders/claim: { reference, phone }
// reference is the 6-character booking reference shown on the confirmation (the end of the order id).
export function validateClaim(body) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send the booking reference and phone as a JSON object');
  const reference = typeof body.reference === 'string' ? body.reference.trim().toLowerCase() : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim() : '';
  const errors = {};
  if (!/^[a-f\d]{6}$/.test(reference)) errors.reference = 'The booking reference is 6 letters and numbers, e.g. 918C38';
  if (!PHONE_PATTERN.test(phone) || phone.length > 15) errors.phone = 'Phone must be digits only';
  if (Object.keys(errors).length) throw new HttpError(400, 'Please check the booking details', errors);
  return { reference, phone };
}

// POST /assistant: { message, lastLessonIds?, hasPlan?, history? }
// history is the last few turns, [{ role: 'user' | 'assistant', text }], so follow-ups make sense.
export function validateAssistantRequest(body) {
  if (!isPlainObject(body)) throw new HttpError(400, 'Send your request as a JSON object');

  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!message || message.length > 500) throw new HttpError(400, 'message must be text between 1 and 500 characters');

  const lastLessonIds = Array.isArray(body.lastLessonIds)
    ? body.lastLessonIds.filter((id) => typeof id === 'string' && /^[a-f\d]{24}$/i.test(id)).slice(0, 8)
    : [];

  // Keep turns that alternate user → assistant and end on an assistant turn, as the Claude API expects
  // (the new message is added after them as the next user turn).
  const history = [];
  for (const turn of Array.isArray(body.history) ? body.history.slice(-6) : []) {
    if (!isPlainObject(turn) || typeof turn.text !== 'string' || !turn.text.trim()) continue;
    const role = turn.role === 'assistant' ? 'assistant' : turn.role === 'user' ? 'user' : null;
    const expected = history.length % 2 === 0 ? 'user' : 'assistant';
    if (role === expected) history.push({ role, content: turn.text.trim().slice(0, 600) });
  }
  if (history.length % 2 === 1) history.pop();

  return { message, lastLessonIds, hasPlan: body.hasPlan === true, history };
}
