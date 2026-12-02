// Welcome email with the "confirm your registration" button.
// Table layout and inline styles, because many email clients ignore <style> and flexbox.
import { escapeHtml } from '../lib/escape.js';

export function renderWelcomeEmail({ firstName, confirmUrl }) {
  const name = escapeHtml(firstName);
  const url = escapeHtml(confirmUrl);
  const font = "Rubik, 'Helvetica Neue', Arial, sans-serif";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Welcome to Omnifood</title>
</head>
<body style="margin:0;padding:0;background-color:#fdf2e9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fdf2e9;">
  <tr>
    <td align="center" style="padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border-radius:11px;">
        <tr>
          <td style="padding:40px 40px 8px 40px;font-family:${font};font-size:24px;font-weight:700;letter-spacing:2px;color:#333333;">
            OMNIF<span style="color:#e67e22;">OO</span>D
          </td>
        </tr>
        <tr>
          <td style="padding:24px 40px 0 40px;font-family:${font};font-size:16px;line-height:1.6;color:#555555;">
            <p style="margin:0 0 16px 0;font-size:20px;font-weight:600;color:#333333;">Hi ${name},</p>
            <p style="margin:0 0 16px 0;">Welcome to Omnifood, the smart 365-days-per-year food subscription that will make you eat healthy again.</p>
            <p style="margin:0 0 24px 0;">Omnifood AI creates a weekly meal plan tailored to your tastes and nutritional needs, and the best chefs in town deliver it to your door. One last step: please confirm your registration.</p>
          </td>
        </tr>
        <tr>
          <td align="center" style="padding:8px 40px 24px 40px;">
            <a href="${url}" style="display:inline-block;padding:16px 32px;border-radius:9px;background-color:#e67e22;color:#45260a;font-family:${font};font-size:18px;font-weight:600;text-decoration:none;">Confirm my registration</a>
          </td>
        </tr>
        <tr>
          <td style="padding:0 40px 40px 40px;font-family:${font};font-size:14px;line-height:1.6;color:#6f6f6f;">
            <p style="margin:0 0 8px 0;">Or paste this link into your browser:</p>
            <p style="margin:0 0 16px 0;word-break:break-all;color:#cf711f;">${url}</p>
            <p style="margin:0;">This link expires in 48 hours. If you didn't sign up, you can ignore this email.</p>
          </td>
        </tr>
      </table>
      <p style="margin:16px 0 0 0;font-family:${font};font-size:12px;color:#767676;">Omnifood, Inc. &middot; 623 Harrison St., 2nd Floor, San Francisco, CA 94107</p>
    </td>
  </tr>
</table>
</body>
</html>`;

  return { subject: 'Welcome to Omnifood - please confirm your registration', html };
}
