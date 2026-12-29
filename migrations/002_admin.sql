-- Failed sign-ins (the address is stored only as a keyed hash) and what admins did.
CREATE TABLE sign_in_failures (
  who    text PRIMARY KEY,
  fails  int NOT NULL,
  since  timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE admin_log (
  id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at     timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL,
  detail text
);
