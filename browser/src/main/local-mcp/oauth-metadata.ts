/**
 * The documents an MCP client reads to find this port's sign-in (RFC 9728 and RFC 8414), and the
 * 401 header that points to them. Every address is built from the port's own constants, never from
 * a request's Host header, so a caller cannot make the port name another server.
 */
import { MCP_HOST, MCP_PATH, MCP_PORT } from './constants.ts';

/** Where the port listens; also the sign-in's issuer. */
export const ORIGIN = `http://${MCP_HOST}:${MCP_PORT}`;

/** Where the resource document is served; clients ask with and without the MCP path appended. */
export const RESOURCE_PATH = '/.well-known/oauth-protected-resource';
/** Where the sign-in server's document is served. */
export const AUTH_SERVER_PATH = '/.well-known/oauth-authorization-server';
/** Where an app registers itself. */
export const REGISTER_PATH = '/register';
/** Where the person is asked. */
export const AUTHORIZE_PATH = '/authorize';
/** Where a sign-in code is exchanged for the token. */
export const TOKEN_PATH = '/token';

/** Sent with a 401, so a client that has no token learns it can sign in. A bare 401 stays a 401. */
export const CHALLENGE = { 'WWW-Authenticate': `Bearer resource_metadata="${ORIGIN}${RESOURCE_PATH}${MCP_PATH}"` };

/** The MCP endpoint, and the one server that signs in to it. */
export const RESOURCE = {
  resource: ORIGIN + MCP_PATH,
  authorization_servers: [ORIGIN],
  bearer_methods_supported: ['header'],
};

/** The sign-in server: a code with S256 PKCE for a public client, and nothing else. */
export const AUTH_SERVER = {
  issuer: ORIGIN,
  authorization_endpoint: ORIGIN + AUTHORIZE_PATH,
  token_endpoint: ORIGIN + TOKEN_PATH,
  registration_endpoint: ORIGIN + REGISTER_PATH,
  response_types_supported: ['code'],
  grant_types_supported: ['authorization_code'],
  code_challenge_methods_supported: ['S256'],
  token_endpoint_auth_methods_supported: ['none'],
};
