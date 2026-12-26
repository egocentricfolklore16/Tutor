# Tutor check

Asks the live tutor 50+ questions and flags replies that need a look. Run it before and after changing the tutor.

1. Make a test account in the app. Don't use a real student's: planning questions can leave suggestions behind.
2. In the project folder, run:

   ```
   TUTOR_CHECK_EMAIL=... TUTOR_CHECK_PASSWORD=... npm run check:tutor
   ```

   Add an area to ask only some of them, for example `npm run check:tutor -- care`.
3. Read `tutor-check-results.json`. The checks only look for words, so a pass doesn't prove that a reply is good, and a
   `LOOK` isn't always a mistake. A person should read every reply under "Care".

A full run takes over 10 minutes, because the tutor allows 30 messages in 10 minutes for each student.
