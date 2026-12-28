export function transitionLogin(previousLogin, observedLogin) {
  const previous = typeof previousLogin === "string" && previousLogin.length ? previousLogin : null;
  const observed = typeof observedLogin === "string" && observedLogin.length ? observedLogin : null;

  return {
    currentLogin: observed || previous,
    change: previous && observed && previous !== observed
      ? { from: previous, to: observed }
      : null
  };
}
