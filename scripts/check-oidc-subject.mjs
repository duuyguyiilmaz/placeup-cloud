import assert from 'node:assert/strict';

const url = new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
url.searchParams.set('audience', 'sts.amazonaws.com');
const response = await fetch(url, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` }, signal: AbortSignal.timeout(15_000) });
assert.ok(response.ok, 'GitHub OIDC token request failed.');
const token = (await response.json()).value;
const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
const context = process.env.GITHUB_EVENT_NAME === 'pull_request' ? 'pull_request' : `ref:${process.env.GITHUB_REF}`;
const expected = `repository_id:${process.env.GITHUB_REPOSITORY_ID}:actor_id:${process.env.GITHUB_ACTOR_ID}:${context}`;
assert.equal(claims.sub, expected, 'OIDC subject does not match the repository/actor/context trust template.');
assert.equal(claims.aud, 'sts.amazonaws.com');
console.log('GitHub OIDC subject matches the immutable repository, allowed actor and workflow context.');
