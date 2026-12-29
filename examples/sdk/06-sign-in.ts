// Sign in with a stored login: the password is sealed on the profile, and the agent's sign_in tool types it without ever seeing it.
import { Oya } from '@oya-ai/browser';

const oya = new Oya();
const url = new URL(process.env.LOGIN_URL!);

const profile = await oya.profiles.use('sign-in-example'); // the same name is the same device and logins on every run
await profile.setCredentials({
  domain: url.hostname,
  username: process.env.LOGIN_USER!,
  password: process.env.LOGIN_PASSWORD!,
});

await using browser = await oya.browser.start({ profile });
console.log(await browser.ask(`Go to ${url.href} and sign in, then tell me what the page says.`));
