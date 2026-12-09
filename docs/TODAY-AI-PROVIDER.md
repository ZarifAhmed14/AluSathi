# Today's tasks: free AI provider

Checked 30 November 2026 against OpenRouter's own documentation. No account or
live authenticated completion was tested for this research.

## Zero-cost boundary

Use the fixed model ID `openrouter/free`. OpenRouter describes it as selecting
only free models that support the requested features, with zero input/output
token pricing. Do not accept a model ID from the browser, use `openrouter/auto`,
or provide a fallback list containing paid IDs.
[Model page](https://openrouter.ai/openrouter/free),
[router guide](https://openrouter.ai/docs/guides/routing/routers/free-router).

The free-model collection says its free variants can be used without buying
credits. An OpenRouter account/API key is still required. One key can access
both free and paid models, so the fixed server-side model choice matters.
[Official free-model FAQ](https://openrouter.ai/collections/free-models).

The pricing page currently lists 20 requests/minute and 50/day for free models;
the higher purchased-credit tier is unnecessary here. Failed attempts count,
and providers can impose further capacity limits. Negative account balances
can also block free calls. Actual key metadata is available from
`GET https://openrouter.ai/api/v1/key`; do not expose that response to browsers.
[Pricing](https://openrouter.ai/pricing),
[limits](https://openrouter.ai/docs/api_reference/limits).

## Request and validation

Call `POST https://openrouter.ai/api/v1/chat/completions` from the server with
`Authorization: Bearer <server-held key>`, bounded input and output, and a
timeout. Use `response_format.type = "json_schema"`, with a small strict schema
for reviewed task IDs and any permitted explanation fields.
[API reference](https://openrouter.ai/docs/api_reference/overview),
[structured outputs](https://openrouter.ai/docs/guides/features/structured-outputs).

Recommended provider restrictions:

```json
{
  "model": "openrouter/free",
  "provider": {
    "require_parameters": true,
    "data_collection": "deny",
    "max_price": { "prompt": 0, "completion": 0, "request": 0 }
  }
}
```

`require_parameters` filters incompatible endpoints. Strict-schema enforcement
still varies between providers; validate output locally, including whether each
returned ID belongs to the supplied reviewed task list. The price ceiling
rejects routes exceeding the selected price rather than silently paying more.
Only the free router should be configured; provider failover within that router
does not authorize a paid-model fallback.
[Provider routing](https://openrouter.ai/docs/guides/routing/provider-selection).

## Privacy and availability

`data_collection: "deny"` filters providers whose policies permit storage/use of
inputs. It is not the same guarantee as zero data retention; OpenRouter exposes
separate `zdr` filtering. Privacy restrictions can leave no eligible free
endpoint. Keep the normal task plan visible when calls are unavailable, limited,
malformed or rejected; do not automatically switch to paid models or relax the
privacy setting.
[Data policies and ZDR](https://openrouter.ai/docs/guides/routing/provider-selection#requiring-providers-to-comply-with-data-policies).

Send only the minimum crop stage, weather facts, photo-result category and
reviewed task descriptions required for this feature. Exclude names, contact
details, credentials, raw photos, diary free text and precise coordinates.
That minimisation is the implementation recommendation here, not a provider
promise. Cached generated results should be tied to their exact input context
and labelled as saved when offline.
