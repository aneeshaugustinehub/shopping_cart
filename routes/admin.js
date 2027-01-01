var express = require("express");
var router = express.Router();
var productHelprer = require("../helpers/product-helper");
const { Admin } = require("mongodb");
const productHelper = require("../helpers/product-helper");
const { response } = require("../app");
const userHelpers = require("../helpers/user-helpers");
const { log } = require("handlebars/runtime");
const fs = require('fs');
const path = require('path');

/**
 * Ensures the target directory exists and moves the uploaded image if present.
 */
function saveUploadedImage(req, destPath, onSuccess, next) {
  if (!req.files || !req.files.image) {
    return onSuccess();
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  req.files.image.mv(destPath, (err) => {
    if (err) {
      console.log(err);
      return next(err);
    }
    onSuccess();
  });
}


const varifyAdmin = (req, res, next) => {
  if (req.session.admin) {
    next();
  } else {
    res.render("admin/login", { admin: true });
  }
};

/* GET users listing. */
router.get("/", varifyAdmin, function (req, res, next) {
  productHelprer.getAllProducts().then((produtcs) => {
    //console.log(produtcs);
    res.render("admin/view-products", { admin: true, produtcs });
  });
});
router.get("/add-product", varifyAdmin, function (req, res) {
  res.render("admin/add-product", { admin: true});
});
router.post("/add-product", varifyAdmin, (req, res, next) => {
  productHelprer.addProduct(req.body, (id) => {
    saveUploadedImage(
      req,
      "./public/product-images/" + id + ".jpg",
      () => {
        res.redirect("/admin/");
        console.log("product added");
      },
      next
    );
  });
});
router.get("/delete-product/:id", varifyAdmin, (req, res) => {
  let proId = req.params.id;
  productHelper.deleteProduct(proId).then((response) => {
    try {
      fs.rmSync("./public/product-images/" + proId + ".jpg", {
        force: true,
      });
      console.log("File deleted successfully.");
    } catch (error) {
      console.error("Error deleting file:", error);
    }
    
    res.redirect("/admin/");
  });
});
router.get("/edit-product/:id", varifyAdmin, async (req, res) => {
  let product = await productHelper.getProductDetails(req.params.id);
  console.log(product + "products");
  res.render("admin/edit-product", { product });
});
router.post("/update-product/:id", varifyAdmin, (req, res, next) => {
  console.log(req.params);
  let id = req.params.id;
  console.log(id);
  productHelper.updateProduct(req.params.id, req.body).then(() => {
    console.log(req.body);
    saveUploadedImage(
      req,
      "./public/product-images/" + id + ".jpg",
      () => res.redirect("/admin"),
      next
    );
  });
});
router.get("/products", varifyAdmin, function (req, res, next) {
  productHelprer.getAllProducts().then((produtcs) => {
    //console.log(produtcs);
    res.render("admin/view-products", { admin: true, produtcs });
  });
});
router.get("/all-users", varifyAdmin, function (req, res, next) {
  userHelpers.getAllUsers().then((users) => {
    res.render("admin/view-all-users", { admin: true, users });
  });
});

router.get("/all-orders", varifyAdmin, function (req, res, next) {
  productHelprer.getAllOrder().then((order) => {
    //console.log(produtcs);
    res.render("admin/view-all-orders", { admin: true, order });
  });
});


router.get("/login", (req, res) => {
  if (req.session.admin) {
    res.redirect("/");
  } else {
    res.render("admin/login", {
      loginErr: req.session.userLoginErr,
    });
    req.session.userLoginErr = false;
  }
});
router.post("/login", (req, res) => {
  productHelper.adminlogin(req.body).then((response) => {
    if (response.status) {
      req.session.admin = response.user;
      req.session.admin.loggedIn = true;
      res.redirect("/admin");
    } else {
      req.session.LoginErr = "invalid username or password";
      res.redirect("/admin");
    }
  });
});
router.get("/logout", (req, res) => {
  req.session.admin = null;
  res.redirect("/admin");
});
router.get("/add-details",varifyAdmin,async (req,res)  =>{
  banner= await productHelprer.getAllBanner()

  res.render("admin/add-banner",{ admin: true ,banner})
});
router.post("/add-banner", varifyAdmin, (req, res, next) => {
  productHelprer.addBanner(req.body, (id) => {
    console.log(req.body);
    saveUploadedImage(
      req,
      "./public/banner-images/" + id + ".jpg",
      () => {
        res.redirect("/admin/");
        console.log("banner added");
      },
      next
    );
  });
});
// admin login
router.get("/superadmin", (_req, res) => {
  res.render("admin/superadmin");
});
router.post("/superadmin", (req, res) => {
  console.log("singup");
  productHelper.adminSignup(req.body).then((response) => {
    //console.log(response);
    req.session.admin = response;
    req.session.admin.loggedIn = true;
    res.redirect("/admin");
  });
});


router.get("/delete-Banner/:id", varifyAdmin, (req, res) => {
  let bannerId = req.params.id;
  productHelper.deleteBanner(bannerId).then((response) => {
    try {
      fs.rmSync("./public/banner-images/" + bannerId + ".jpg", {
        force: true,
      });
      console.log("File deleted successfully.");
    } catch (error) {
      console.error("Error deleting file:", error);
    }
    res.redirect("/admin/add-details");
  });
});

module.exports = router;
