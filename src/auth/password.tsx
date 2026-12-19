const requirements = [
  { text: '12 or more characters', matches: (value: string) => value.length >= 12 },
  { text: 'Uppercase and lowercase letters', matches: (value: string) => /[A-Z]/.test(value) && /[a-z]/.test(value) },
  { text: 'A number and a symbol', matches: (value: string) => /[0-9]/.test(value) && /[!@#$%^&*()_+=\[\]{}|\\`~:;'"<>,.?/-]/.test(value) },
];

export function validPassword(value: string) { return requirements.every(({ matches }) => matches(value)); }

export function PasswordRules({ value }: { value: string }) {
  return <ul className="password-rules">{requirements.map(({ text, matches }) => <li key={text} data-met={matches(value)}>{text}{matches(value) ? ' ✓' : ''}</li>)}</ul>;
}

export function authError(error: unknown) {
  const messages: Record<string, string> = {
    NotAuthorizedException: 'Check your email and password and try again.',
    UserNotFoundException: 'Check your email and password and try again.',
    CodeMismatchException: 'That code does not match. Enter the latest six-digit code.',
    ExpiredCodeException: 'That code expired. Request a new code.',
    UsernameExistsException: 'This email already has an account. Sign in or reset your password.',
    InvalidPasswordException: 'Choose a password that meets every requirement.',
    PasswordHistoryPolicyViolationException: 'Choose a password you have not used before.',
    TooManyRequestsException: 'Too many requests. Wait a minute, then try again.',
    LimitExceededException: 'Too many attempts. Wait a minute, then try again.',
    CodeDeliveryFailureException: 'Cognito could not send the email. Check the address and try again.',
    NetworkError: 'Could not reach Cognito. Check your connection and try again.',
  };
  return (error instanceof Error ? messages[error.name] : undefined) ?? 'Cognito could not complete that request. Try again.';
}
