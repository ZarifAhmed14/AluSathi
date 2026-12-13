// Local SQLite and worker implementations stay outside hosted handlers.
export default function unavailable(_request, response) {
  response.statusCode = 503;
  response.setHeader('Content-Type', 'application/json');
  response.setHeader('Cache-Control', 'no-store');
  response.end(JSON.stringify({ error: 'shared_database_not_configured' }));
}
