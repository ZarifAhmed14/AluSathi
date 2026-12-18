import { forward } from '../server/hosted-gateway.mjs';

export default function handler(req, res) {
  return forward(req, res, 'buyer-requests');
}
