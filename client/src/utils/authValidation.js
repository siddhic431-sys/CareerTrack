const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const MIN_PASSWORD_LENGTH = 8
export const MAX_PASSWORD_BYTES = 72

const utf8Encoder = new TextEncoder()

/**
 * Returns the exact UTF-8 byte length of a string (matches backend bcrypt 72-byte limit).
 */
export const getUtf8ByteLength = (value) => {
  if (typeof value !== 'string') return 0
  return utf8Encoder.encode(value).length
}

/**
 * Client-side validation for login form (backend remains final authority).
 */
export const validateLoginForm = ({ email, password }) => {
  const errors = {}
  const normalizedEmail = (email || '').trim().toLowerCase()

  if (!normalizedEmail) {
    errors.email = 'Email address is required.'
  } else if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Password is required.'
  } else if (getUtf8ByteLength(password) > MAX_PASSWORD_BYTES) {
    errors.password = `Password cannot exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`
  }

  return errors
}

/**
 * Client-side validation for registration form (matches backend rules incl. 72-byte limit).
 */
export const validateRegisterForm = ({ name, email, password, confirmPassword }) => {
  const errors = {}
  const trimmedName = (name || '').trim()
  const normalizedEmail = (email || '').trim().toLowerCase()

  if (!trimmedName) {
    errors.name = 'Full name is required.'
  } else if (trimmedName.length < 2) {
    errors.name = 'Full name must be at least 2 characters.'
  } else if (trimmedName.length > 80) {
    errors.name = 'Full name cannot exceed 80 characters.'
  }

  if (!normalizedEmail) {
    errors.email = 'Email address is required.'
  } else if (normalizedEmail.length > 254 || !EMAIL_REGEX.test(normalizedEmail)) {
    errors.email = 'Enter a valid email address.'
  }

  if (!password) {
    errors.password = 'Password is required.'
  } else if (password.trim().length === 0) {
    errors.password = 'Password cannot contain only spaces.'
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
  } else if (getUtf8ByteLength(password) > MAX_PASSWORD_BYTES) {
    errors.password = `Password cannot exceed ${MAX_PASSWORD_BYTES} UTF-8 bytes.`
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.'
  } else if (password !== confirmPassword) {
    errors.confirmPassword = 'Passwords do not match.'
  }

  return errors
}
