# Secure Login Account Validation

The Create Secure Login Account form validates data in the browser and again in the Express API. Browser checks are for immediate feedback; server checks are authoritative.

## Validation rules

| Field | Invalid input | Accepted input / rule |
|---|---|---|
| Full Name | Blank, one word only, numeric or unsupported special characters | At least two name parts; letters, combining marks, spaces, apostrophes, periods and hyphens are supported |
| Work Email | Blank, malformed, over 254 characters, or already assigned to an account | Valid email; trimmed and stored lowercase; database unique index prevents duplicate accounts |
| Contact No | Blank, fewer/more than 10 digits, country prefix, spaces, punctuation or letters | Exactly 10 decimal digits (`0`-`9`) |
| Temporary Password | 1-7 characters, whitespace-only, or more than 128 characters | Leave blank for a one-time generated password, or enter 8-128 non-blank characters |
| Role | Blank or unknown role | One of the configured application roles |
| Department | Blank or not in the configured department catalogue for staff accounts | A configured department; not required for Patient accounts |
| Patient link | Missing for Patient role, set for staff role, or already linked to a login | Existing Patient ID, once per patient login |
| Staff link | Nonexistent or already linked to another login; not allowed for Patient role | Existing unlinked staff profile, or create a new linked staff profile |
| Doctor link | Missing for Doctor role, set for another role, nonexistent or already linked | Existing unlinked Doctor profile for Doctor role |
| Account status | Any value other than Active/Inactive | Active permits login; Inactive blocks login |

## Contact number requirement

The login-account Contact No field accepts exactly ten digits. Do not enter `+91`, spaces, hyphens or other symbols. For example, `9876543210` is accepted and `79798365` is rejected.

The same contact-number validator is shared between the browser and the server. The `POST /api/v1/users` and `PATCH /api/v1/users/:id` endpoints enforce it even if a request bypasses the UI.

## Existing staff-account test cases

The original 15 staff-account test cases remain covered, including required Full Name, valid full name, required/valid/duplicate email, role and department selection, optional generated password, short-password rejection, explicit password acceptance, and Active/Inactive account handling. Additional tests cover exact ten-digit contact values, malformed names, role-specific record links and email normalization.

Run the tests from the project root with:

```bash
npm install
npm test
```
