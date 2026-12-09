# "Publish now" button for the magazine sheet

Adds a **📚 Magazines** menu to the Google Sheet. **Publish now** rebuilds the
website straight away (about 1–2 minutes) instead of waiting for the 6-hourly check.
It sends the magazines (first tab) and the photo galleries (tab named **Galleries**, see ../../GALLERY.md).

## One-time setup (about 5 minutes)

### 1. Make a GitHub token
1. GitHub → your picture → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. **Resource owner:** `ngongroad-youth`. **Repository access:** *Only select repositories* → `pathfinder-magazine`.
3. **Permissions → Repository permissions → Contents: Read and write** (this is what lets it start the publish).
4. Expiration: up to 1 year. Generate and copy the token.
   (If the organization requires approval for tokens, an owner approves it under the org's *Settings → Personal access tokens → Pending requests*.)

### 2. Add the script to the sheet
1. In the sheet: **Extensions → Apps Script**.
2. Delete what is there, paste everything from `PublishButton.gs`, click **Save** 💾.
3. Back in the sheet, reload the page. The **📚 Magazines** menu appears.
4. **Magazines → Set GitHub token…** → paste the token. Google asks for permission the first time: **Continue → choose your account → Advanced → Go to … → Allow**.

### 3. Use it
- **Magazines → Publish now** after adding or changing a row.
- Or **Turn ON auto-publish on edit**: the site updates by itself about a minute after the last change.

Only people with edit access to the sheet see the menu. The token is stored in the
script's properties, not in the sheet cells, so viewers can't see it.
