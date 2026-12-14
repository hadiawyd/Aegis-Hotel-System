// Password strength rule: 8+ characters, 1 uppercase letter, 1 digit
const STRONG = /^(?=.*[A-Z])(?=.*\d).{8,}$/;

export const PASSWORD_ISSUE = 'Must be at least 8 characters with 1 uppercase letter and 1 digit.';

export const isStrongPassword = (value) => typeof value === 'string' && STRONG.test(value);
