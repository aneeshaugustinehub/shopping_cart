const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const db = require("./config/connection");
const collection = require("./config/collections");

const PRODUCT_COUNT = 100;
const PRODUCT_IMAGE_DIR = path.join(__dirname, "public", "product-images");
const FALLBACK_IMAGE_PATH = path.join(__dirname, "public", "images", "banner.jpg");

const CATEGORIES = [
  "Electronics",
  "Clothing",
  "Home & Kitchen",
  "Books",
  "Sports & Outdoors",
  "Footwear",
  "Accessories",
  "Beauty & Personal Care",
  "Toys & Games",
  "Office Supplies",
];

const ADJECTIVES = [
  "Classic",
  "Pro",
  "Essential",
  "Ultra",
  "Compact",
  "Premium",
  "Modern",
  "Everyday",
  "Smart",
  "Eco",
];

const ITEMS_BY_CATEGORY = {
  Electronics: ["Wireless Headphones", "Bluetooth Speaker", "Power Bank", "USB-C Hub", "Mechanical Keyboard", "Gaming Mouse", "Webcam", "Smartwatch", "LED Desk Lamp", "Portable SSD"],
  Clothing: ["Cotton T-Shirt", "Denim Jacket", "Hoodie", "Chino Pants", "Polo Shirt", "Linen Shirt", "Track Pants", "Windbreaker", "Sweatshirt", "Cargo Shorts"],
  "Home & Kitchen": ["Coffee Maker", "Stainless Kettle", "Non-Stick Pan", "Ceramic Mug Set", "Knife Block", "Air Fryer", "Blender", "Storage Jar Set", "Cutting Board", "Table Lamp"],
  Books: ["Clean Code Guide", "World Atlas", "Cooking Basics", "Design Patterns", "Astronomy Handbook", "Short Stories", "History Digest", "Mindfulness Journal", "Python Workbook", "Photography Manual"],
  "Sports & Outdoors": ["Yoga Mat", "Dumbbell Set", "Resistance Bands", "Camping Lantern", "Insulated Flask", "Cycling Helmet", "Jump Rope", "Hiking Backpack", "Tennis Racket", "Running Belt"],
  Footwear: ["Running Shoes", "Canvas Sneakers", "Leather Loafers", "Trail Boots", "Slip-On Sandals", "Training Shoes", "Ankle Boots", "Flip Flops", "Walking Shoes", "Court Sneakers"],
  Accessories: ["Leather Wallet", "Polarized Sunglasses", "Canvas Backpack", "Analog Watch", "Laptop Sleeve", "Travel Organizer", "Silk Scarf", "Baseball Cap", "Braided Belt", "Keychain Multi-Tool"],
  "Beauty & Personal Care": ["Face Cleanser", "Moisturizing Cream", "Vitamin C Serum", "Herbal Shampoo", "Sunscreen SPF 50", "Beard Oil", "Lip Balm Pack", "Body Lotion", "Hair Dryer", "Bath Towel Set"],
  "Toys & Games": ["Building Blocks", "Chess Board", "Jigsaw Puzzle", "Remote Control Car", "Card Game", "Drawing Kit", "Action Figure", "Plush Bear", "Science Kit", "Board Game"],
  "Office Supplies": ["Hardcover Notebook", "Gel Pen Pack", "Desk Organizer", "Monitor Stand", "Whiteboard Set", "Ergonomic Mousepad", "Document Folder", "Sticky Note Cube", "Calculator", "Desk Calendar"],
};

/**
 * Generates deterministic, varied product documents matching the app schema.
 */
function buildProducts(count) {
  const products = [];
  for (let i = 0; i < count; i++) {
    const category = CATEGORIES[i % CATEGORIES.length];
    const items = ITEMS_BY_CATEGORY[category];
    const itemName = items[Math.floor(i / CATEGORIES.length) % items.length];
    const adjective = ADJECTIVES[(i + Math.floor(i / 10)) % ADJECTIVES.length];
    const price = 199 + ((i * 137) % 4800);

    products.push({
      name: `${adjective} ${itemName} #${i + 1}`,
      category,
      price,
      description: `${adjective} ${itemName.toLowerCase()} in the ${category} collection, built for reliable everyday use.`,
    });
  }
  return products;
}

/**
 * Copies a placeholder JPEG image for each inserted product so product cards render cleanly.
 */
function createProductImages(insertedIds) {
  if (!fs.existsSync(FALLBACK_IMAGE_PATH)) {
    console.warn(`Placeholder image not found at ${FALLBACK_IMAGE_PATH}; skipping image creation.`);
    return 0;
  }

  fs.mkdirSync(PRODUCT_IMAGE_DIR, { recursive: true });
  const ids = Object.values(insertedIds);
  for (const id of ids) {
    const destPath = path.join(PRODUCT_IMAGE_DIR, `${id}.jpg`);
    if (!fs.existsSync(destPath)) {
      fs.copyFileSync(FALLBACK_IMAGE_PATH, destPath);
    }
  }
  return ids.length;
}

function connectDb() {
  return new Promise((resolve, reject) => {
    db.connect((err) => {
      if (err) return reject(err);
      resolve(db.get());
    });
  });
}

async function seedProducts() {
  const shouldClear = process.argv.includes("--clear");
  const database = await connectDb();
  const productCollection = database.collection(collection.PRODUCT_COLLECTION);

  if (shouldClear) {
    const deleteResult = await productCollection.deleteMany({});
    console.log(`Cleared ${deleteResult.deletedCount} existing products.`);
  }

  const products = buildProducts(PRODUCT_COUNT);
  const result = await productCollection.insertMany(products);
  const imageCount = createProductImages(result.insertedIds);

  console.log(`Inserted ${result.insertedCount} products into '${collection.PRODUCT_COLLECTION}'.`);
  console.log(`Created ${imageCount} product image files in '${PRODUCT_IMAGE_DIR}'.`);
}

if (require.main === module) {
  seedProducts()
    .catch((err) => {
      console.error("Failed to seed products:", err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}

module.exports = { buildProducts, seedProducts };
