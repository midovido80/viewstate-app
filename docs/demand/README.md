# ViewState Demand

A separate customer app. The customer sends a property request; approved
ViewState accounts receive it, match it with the existing engine and reply.

| Part | Where |
| --- | --- |
| Customer app | `artifacts/demand` |
| Shared form, labels, offers and API contract | `lib/demand` |
| Server tables and functions | `supabase/migrations/20261223160000_demand_requests.sql` |
| Team screens in ViewState | `artifacts/mobile/app/demand`, opened from Settings |

## How a request travels

1. The customer fills four steps and sends. There is no account: the device
   keeps a random key, and only that key can open the request again.
2. Approved accounts see "طلبات ديماند" in ViewState settings. Taking a request
   saves it on that phone as an ordinary ViewState request and runs matching.
3. The team sends a suitable property or a message. The customer receives the
   type, area, price and facts, never the owner, the address or private notes.
4. The customer answers "suits me" or "keep looking", and the team sees it.

Limits on the server: 5 requests a day per phone, 10 an hour per network
address, 2,000 a day in total. The phone number is not verified.

## Turning it on

Each of these changes the live service and needs the owner's approval.

1. Apply the migration to the ViewState Supabase project.
2. Approve each team account by its sign-in email, in the SQL editor:

   ```sql
   insert into viewstate_demand.operators(user_id)
   select id from auth.users where email = '<team account email>';
   ```

   Until this is done nobody sees requests, and the ViewState entry stays hidden.
3. Release a ViewState update containing the team screens.
4. Build the customer app with the two public values in `.env.example`. It has
   its own package name, so it installs beside ViewState.

## Trial without a server

```sh
cd artifacts/demand
EXPO_PUBLIC_DEMAND_DEMO=1 npx expo export --platform web --output-dir ../../test-output/demand-demo
```

The trial keeps everything in the browser, uses sample properties and adds a
switch between the customer screen and a simulated team screen.

## Not included yet

Push notifications, property photos in offers, an English interface, and moving
a request to another phone.
