// Password strength rule from the API Reference: 8+ chars, 1 uppercase letter, 1 digit.
const STRONG = /^(?=.*[A-Z])(?=.*\d).{8,}$/;

export const PASSWORD_ISSUE = 'Must be at least 8 characters with 1 uppercase letter and 1 digit.';

export const isStrongPassword = (value) => typeof value === 'string' && STRONG.test(value);
