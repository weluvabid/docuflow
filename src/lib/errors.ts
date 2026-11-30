export function getErrorMessage(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    if ('name' in error && error.name === 'PasswordException') {
      return 'This PDF is password-protected. Enter its password to continue.';
    }

    if ('message' in error && typeof error.message === 'string' && error.message.trim()) {
      return error.message;
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === 'string' && error.trim()) {
    return error;
  }

  return 'Unable to open this PDF. Check that the file is a valid, readable PDF.';
}

export function toError(value: unknown, fallback = 'An unexpected error occurred.'): Error {
  return value instanceof Error ? value : new Error(fallback);
}
