# Codebase Bug Analysis

Analysis of the `shopping_cart` Node.js / Express / MongoDB application.

---

## 1. Critical Security & Authentication Bugs

### 1.1 Unauthenticated Admin Signup (`/admin/superadmin`)
- **Files:** `routes/admin.js:160-172`, `views/partials/footer.hbs:6`
- **Issue:** `GET /admin/superadmin` and `POST /admin/superadmin` have no authentication or authorization guard (`varifyAdmin` or an "admin already exists" check). In addition, the public footer (`views/partials/footer.hbs:6`) links directly to `/admin/superadmin` labeled as `FAQs`.
- **Impact:** Any unauthenticated visitor can create an admin account and immediately obtain an authenticated admin session.
- **Fix:** Protect `/admin/superadmin` (e.g., restrict via `varifyAdmin` or disable signup once an admin exists) and remove the link from the public footer.

### 1.2 Broken Razorpay Payment Verification (`verifyPayment`)
- **File:** `helpers/user-helpers.js:368-391`
- **Issues:**
  1. **Wrong HMAC secret:** Line 378 uses `"b0wqaM4bIY8QqgJcYBOwpYK"` (missing the trailing `h` from `key_secret: "b0wqaM4bIY8QqgJcYBOwpYKh"` on line 11).
  2. **Literal string hashed instead of order ID:** Line 379 calls `hmac.update('payment[razorpay_order_id]' + "|" + details["payment[razorpay_payment_id]"])`, hashing the literal text `'payment[razorpay_order_id]'` instead of `details["payment[razorpay_order_id]"]`.
  3. **Comparing `Hmac` object instead of digest string:** Line 383 checks `if (hmac == details["payment[razorpay_signature]"])` instead of comparing `generatedKey` (`hmac.digest("hex")`).
  4. **Implicit global variable:** `generatedKey` on line 380 is assigned without `let`/`const`.
- **Impact:** Online payment verification always rejects even for valid Razorpay payments.
- **Fix:** Compute the HMAC using `process.env.RAZORPAY_KEY_SECRET`, hash `${details["payment[razorpay_order_id]"]}|${details["payment[razorpay_payment_id]"]}`, and compare `generatedKey === details["payment[razorpay_signature]"]` (ideally with `crypto.timingSafeEqual`).

### 1.3 `changePaymentStatus` Runtime Crash (`new orderid(orderid)`)
- **File:** `helpers/user-helpers.js:392-406`
- **Issue:** Line 397 uses `{ _id: new orderid(orderid) }` instead of `{ _id: new ObjectId(orderid) }`.
- **Impact:** Throws `TypeError: orderid is not a constructor` whenever `verifyPayment` resolves and tries to mark an order as `"placed"`.
- **Fix:** Replace `new orderid(orderid)` with `new ObjectId(orderid)`.

### 1.4 Hardcoded Secrets & Weak Session Configuration
- **Files:** `helpers/user-helpers.js:9-12, 378`, `views/user/place-order.hbs:85`, `app.js:43-49`
- **Issue:** Razorpay `key_id` and `key_secret` are hardcoded in source files, and `express-session` uses `secret: "key"`.
- **Fix:** Move secrets to environment variables (`.env` excluded from git) and use a strong `SESSION_SECRET`.

### 1.5 Unprotected User Routes & IDOR on Order Placement
- **Files:** `routes/user.js:88-156`, `views/user/place-order.hbs:38-45`
- **Issues:**
  - `GET /add-to-cart/:id`, `POST /change-product-quantity`, `POST /cart-remove`, `POST /place-order`, `GET /order-success`, `GET /view-orders`, `GET /view-order-product/:id`, and `POST /verify-payment` do not use `varifylogin`.
  - Calling `/add-to-cart/:id` or `/view-orders` while logged out crashes with `TypeError: Cannot read properties of undefined (reading '_id')` (`routes/user.js:89, 141`).
  - `POST /place-order` reads `req.body.userid` from a hidden form input instead of `req.session.user._id`, allowing a caller to place orders or clear carts for arbitrary user IDs.
- **Fix:** Add `varifylogin` (returning `401` JSON for AJAX routes and redirecting for page routes) and always derive the user ID from `req.session.user._id`.

---

## 2. Authentication & Session Bugs

### 2.1 Signup Stores `InsertOneResult` Instead of User/Admin Document in Session
- **Files:** `helpers/user-helpers.js:15-27`, `routes/user.js:47-55`, `helpers/product-helper.js:90-102`, `routes/admin.js:163-172`
- **Issue:** `doSignup` and `adminSignup` resolve with MongoDB's `InsertOneResult` (`{ acknowledged, insertedId }`) instead of the created user/admin document (`_id`, `name`, `Email`).
- **Impact:** After signing up:
  - `req.session.user._id` is `undefined`. Because `new ObjectId(undefined)` in `mongodb@5.9.2` generates a new random `ObjectId` on every call, `addToCart`, `getCartCount`, `getCartProduct`, and `getUserOrder` use a different random ID on every request—making carts and orders disappear.
  - `{{user.name}}` in `views/partials/user-header.hbs:45` and `{{admin.name}}` in `views/partials/admin-header.hbs:46` render blank.
- **Fix:** Fetch or construct the inserted document with `_id: data.insertedId` (omitting `Password`) and store that in `req.session.user` / `req.session.admin`.

### 2.2 Duplicate Email Registrations Allowed
- **Files:** `helpers/user-helpers.js:15-27`, `helpers/product-helper.js:90-102`
- **Issue:** Neither `doSignup` nor `adminSignup` checks whether an account with the same `Email` already exists before inserting.
- **Impact:** Multiple accounts can share the same email, and `findOne({ Email })` during login will only ever authenticate against the first matching record.
- **Fix:** Check for an existing document with the same `Email` (and/or create a unique index on `Email`).

### 2.3 Admin Login Error Never Displayed & Wrong Redirect When Already Logged In
- **File:** `routes/admin.js:114-131`
- **Issues:**
  - `POST /admin/login` (line 128) sets `req.session.LoginErr`, while `GET /admin/login` (line 118) reads `req.session.userLoginErr`. Failed admin logins never display an error message.
  - `GET /admin/login` (line 115) redirects to `"/"` instead of `"/admin"` if `req.session.admin` is already set.
  - `varifyAdmin` (`routes/admin.js:34`) renders `admin/login` with `{ admin: true }`, exposing the admin navigation bar to unauthenticated users.
- **Fix:** Use a dedicated `req.session.adminLoginErr` key in both `GET` and `POST /admin/login`, redirect authenticated admins to `"/admin"`, and omit `admin: true` when rendering the login view.

---

## 3. Product & Admin Management Bugs

### 3.1 Product Update Uses Typoed Field Names (`catogery`, `decription`)
- **Files:** `views/admin/edit-product.hbs:12-20`, `helpers/product-helper.js:69-89`
- **Issue:** `add-product.hbs` and all display templates (`views/admin/view-products.hbs`, `views/user/view-products.hbs`, `views/user/view-order-product.hbs`) use `category` and `description`. However, `edit-product.hbs` uses `name="catogery"` and `name="decription"`, and `productHelper.updateProduct` writes `$set: { name, decription, price, catogery }`.
- **Impact:** Editing a product leaves the old `category` and `description` unchanged in MongoDB while creating unused `catogery` and `decription` fields, so edits appear not to save.
- **Fix:** Rename the inputs in `edit-product.hbs` and the `$set` keys in `updateProduct` to `category` and `description`.

### 3.2 Edit Product Page Renders User Header Instead of Admin Header
- **File:** `routes/admin.js:79`
- **Issue:** `res.render("admin/edit-product", { product })` does not pass `admin: true`.
- **Impact:** `views/layout/layout.hbs:35-39` renders `user-header` instead of `admin-header` on the edit product page.
- **Fix:** Pass `{ admin: true, product }`.

### 3.3 Admin "All Users" Page Has a Non-Functional "View Orders" Button & Admin Order Details Use User Header
- **Files:** `views/admin/view-all-users.hbs:18`, `views/admin/view-all-orders.hbs:26-29`
- **Issues:**
  - In `view-all-users.hbs:18`, the "View Orders" button has `href="#"`.
  - In `view-all-orders.hbs:26-29`, "view product" links to the user route `/view-order-product/{{this._id}}`, which renders with the user header instead of the admin layout.

### 3.4 Destructive Actions Exposed on `GET` Routes
- **Files:** `routes/admin.js:61-74, 175-188`
- **Issue:** `/admin/delete-product/:id` and `/admin/delete-Banner/:id` perform database and filesystem deletions via `GET` requests.
- **Fix:** Use `POST` or `DELETE` requests for state-changing operations.

---

## 4. Cart, Checkout & Order Bugs

### 4.1 `getTotalAmount` and `getCartProductList` Crash on Empty/Missing Cart
- **Files:** `helpers/user-helpers.js:215-267, 295-303`, `routes/user.js:116-123`
- **Issues:**
  - `getTotalAmount` runs `resolve(total[0].total)` (line 264). When the cart has no items, `total` is `[]`, throwing `TypeError: Cannot read properties of undefined (reading 'total')`.
  - `GET /place-order` and `POST /place-order` do not check whether the user actually has a non-empty cart.
  - `getCartProductList` runs `resolve(cart.product)` (line 301) without checking if `cart` is `null`.
- **Fix:** Guard with `resolve(total.length ? total[0].total : 0)` and `resolve(cart ? cart.product : [])`, and prevent `/place-order` when the cart is empty.

### 4.2 `changeProductQuantity` Missing `return` Causes `$inc` After `$pull`
- **Files:** `helpers/user-helpers.js:167-196`, `routes/user.js:93-107`
- **Issues:**
  - In `helpers/user-helpers.js:168-195`, when `details.count == -1 && details.quantity == 1`, it executes `$pull` to remove the item, **does not `return`**, and then executes `$inc` right below it.
  - In `routes/user.js:95-99`, `removeCart` is not awaited before returning `{ removeProduct: true }`, so the subsequent `location.reload()` can race ahead of the DB delete.
- **Fix:** Return immediately after `$pull` (or `await userHelpers.removeCart(req.body)` in `routes/user.js` before sending JSON).

### 4.3 Cart Page & Client Script Bugs
- **Files:** `views/user/cart.hbs:16, 35`, `public/javascripts/script.js:3-15, 46-61`
- **Issues:**
  - `views/user/cart.hbs:35` renders `<span id="total">'{{totalValue}}'</span>` with literal single quotes around the initial total.
  - `public/javascripts/script.js:9-10`: when the cart is initially empty, `getCartCount` returns `null`, so `#cart-count` has `""` inner HTML; `parseInt("") + 1` evaluates to `NaN`, displaying `NaN` in the navbar badge.
  - `public/javascripts/script.js:58`: in `removeCart`, the `else` branch references `quantity` and `count`, which are undefined in `removeCart` (`ReferenceError`).
  - `views/user/cart.hbs:16`: inline style typo `hight:70px` (also `hight: auto;` in `views/admin/edit-product.hbs:23`).

### 4.4 `placeOrder` Status Typos & Unawaited Cart Deletion
- **File:** `helpers/user-helpers.js:271, 286-290`
- **Issues:**
  - Line 271 sets `status` to `"palced"` (for COD) or `"penting"` (for online) instead of `"placed"` / `"pending"`.
  - Lines 286-290 call `deleteOne(...)` on `CART_COLLECTION` without awaiting it before `resolve(response.insertedId)`.

### 4.5 `generateRazorpay` Hangs on Razorpay API Error
- **File:** `helpers/user-helpers.js:349-367`
- **Issue:** When `instance.orders.create` returns `err`, it logs `err` without calling `reject(err)`, causing `POST /place-order` to hang indefinitely.

### 4.6 "Buy Now" Button Only Adds to Cart & Duplicate Element IDs
- **File:** `views/user/view-products.hbs:59, 68, 74`
- **Issues:**
  - Both "Add To Cart" and "Buy Now" call `addToCart('{{this._id}}')` and share duplicate `id="btnadd"` on every product card.
  - Line 59 has a stray semicolon in the HTML attributes: `height="240px" ;`.

---

## 5. Views, App Configuration & Error Handling Bugs

### 5.1 Broken Footer Year Expression (`{{date format="YYYY"}}`)
- **Files:** `views/partials/footer.hbs:9`, `app.js:28-40`
- **Issue:** `views/partials/footer.hbs:9` uses `{{date format="YYYY"}}`, but no `date` Handlebars helper is registered in `app.js`. Handlebars renders an empty string (`©  Company, Inc`). (An unused `getYear()` function exists in `public/javascripts/script.js:65-67`.)
- **Fix:** Register a year/date helper in `app.js` or pass the current year from middleware.

### 5.2 `app.js` Typo in `partialsDir` Option
- **File:** `app.js:34`
- **Issue:** `parlialsDir: __dirname + "/views/parlials/"` has a typo in both the option key (`parlialsDir` instead of `partialsDir`) and directory name (`parlials` instead of `partials`). It only works by coincidence because `express-handlebars` falls back to `views/partials/`.

### 5.3 Relative Asset Paths Break on Nested Routes
- **Files:** `views/layout/layout.hbs:9`, `views/user/cart.hbs:17`, `views/user/view-products.hbs:24`, `views/index.hbs:9`
- **Issues:**
  - `images/User-Profile.png`, `product-images/{{this.product._id}}.jpg`, and `banner-images/{{this._id}}.jpg` lack a leading `/`, which breaks on nested paths.
  - `views/index.hbs:9` uses `/public/product-images/...` (and `produtcs`), though static middleware mounts `public/` at `/`.

### 5.4 Implicit Global Variables & Unhandled Promise Rejections
- **Files:** `routes/user.js:27`, `routes/admin.js:143`, `helpers/product-helper.js`, `helpers/user-helpers.js`
- **Issues:**
  - `banner = await productHelprer.getAllBanner()` in `routes/user.js:27` and `routes/admin.js:143` omits `let`/`const`, leaking `banner` to the global scope.
  - Most helper functions wrap `async` callbacks in `new Promise(...)` without `try/catch` or `.catch(reject)`, and routes rarely pass errors to `next(err)`. Any MongoDB or `bcrypt` failure results in an unhandled promise rejection or hanging HTTP request.

### 5.5 Unused Imports / Middleware
- **Files:** `app.js:3-4, 6`, `routes/admin.js:4, 6, 8`, `routes/user.js:4, 6, 7`
- **Issue:** `cookieParser` and `logger` (`morgan`) are imported in `app.js` but never mounted (`app.use(...)`), and several unused imports exist in `routes/admin.js` and `routes/user.js` (including circular `require("../app")` in `routes/user.js:6`, `routes/admin.js:6`, `helpers/product-helper.js:6`, and `helpers/user-helpers.js:6`).
