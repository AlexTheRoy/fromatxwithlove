export const STOCK = 10;
// Generic item names; US retail prices are samples. Sizes in stock are samples: replace prices, sizes and pictures with real inventory.
export const NUM = ['2', '4', '6', '8', '10', '12'], DUAL = ['XS/S', 'M/L', 'XL/XXL'], ONE = ['One size'];
export const CATALOG = [
  { id: "scuba", name: "Oversized Half-Zip Hoodie", price: 128, color: "#B23A68", sizes: DUAL, inStock: ["XS/S", "M/L"], on: ["spring", "fall", "winter"], w: 710, h: 958, rail: 238, front: false, src: "/img/scuba.webp", note: "Soft fleece with a roomy fit that lands right around the waistband. The one everybody asks for." },
  { id: "legging", name: "High-Rise Pant 25\"", price: 98, color: "#2B3A6B", sizes: NUM, inStock: ["2", "4", "6", "8", "12"], on: ["spring", "summer", "fall", "winter"], w: 296, h: 971, rail: 119, front: true, src: "/img/legging.webp", note: "High waist, 25 inch leg and that barely there feel. Wear them to class, then to lunch." },
  { id: "puffer", name: "Cropped Puffer Jacket", price: 298, color: "#A30F40", sizes: NUM, inStock: ["4", "6", "8", "10"], on: ["fall", "winter"], w: 704, h: 938, rail: 232, front: false, src: "/img/puffer.webp", note: "Big, warm and cropped, with a collar you can disappear into when a norther blows in." },
  { id: "tennis", name: "Pleated High-Rise Tennis Skirt", price: 78, color: "#B80F46", sizes: NUM, inStock: ["2", "4", "8", "10"], on: ["spring", "summer"], w: 810, h: 781, rail: 164, front: true, src: "/img/tennis.webp", note: "Pleats with plenty of swish, on the court or nowhere near one." },
  { id: "define", name: "Fitted Full-Zip Jacket", price: 128, color: "#7A6A4E", sizes: NUM, inStock: ["4", "6", "8"], on: ["spring", "fall", "winter"], w: 604, h: 928, rail: 196, front: false, src: "/img/define.webp", note: "Fitted, full zip and flattering over just about anything." },
  { id: "beltbag", name: "Belt Bag 1L", price: 38, color: "#2E2E36", sizes: ONE, inStock: ["One size"], on: ["spring", "summer", "fall", "winter"], w: 458, h: 942, rail: 122, front: true, src: "/img/beltbag.webp", note: "Phone, keys, cards, lip balm. Wear it at the waist or across your chest." },
  { id: "funnel", name: "Oversized Funnel-Neck Half Zip", price: 118, color: "#5C5E69", sizes: DUAL, inStock: ["XS/S", "M/L", "XL/XXL"], on: ["fall", "winter"], w: 696, h: 900, rail: 236, front: false, src: "/img/funnel.webp", note: "The hoodie without the hood. Tall neck, half zip, same roomy fit." },
  { id: "groove", name: "High-Rise Flared Pant", price: 118, color: "#34343D", sizes: NUM, inStock: ["4", "6", "8", "10", "12"], on: ["spring", "fall", "winter"], w: 394, h: 964, rail: 158, front: true, src: "/img/groove.webp", note: "Close from waist to knee, then a flare that skims the floor." },
  { id: "swiftly", name: "Long-Sleeve Running Shirt", price: 78, color: "#6F55A8", sizes: NUM, inStock: ["2", "4", "6", "8"], on: ["spring", "fall", "winter"], w: 566, h: 910, rail: 186, front: false, src: "/img/swiftly.webp", note: "A light running layer with very few seams to rub." },
  { id: "short", name: "High-Rise Lined Short 2.5\"", price: 68, color: "#96660A", sizes: NUM, inStock: ["4", "6", "8", "10"], on: ["spring", "summer"], w: 838, h: 782, rail: 164, front: true, src: "/img/short.webp", note: "Lined, light and cut with extra room to move. July in Texas, solved." },
  { id: "aligntank", name: "Cropped Tank Top", price: 68, color: "#B53A26", sizes: NUM, inStock: ["2", "4", "6", "8", "10"], on: ["spring", "summer"], w: 676, h: 821, rail: 158, front: true, src: "/img/aligntank.webp", note: "Soft, close and cropped to meet a high waist." }
];
export const LOOKS = [
  { name: 'Coffee run on South Congress', ids: ['scuba', 'legging', 'beltbag'], w: 236, src: '/img/set1.webp' },
  { name: 'The first real norther', ids: ['puffer', 'aligntank', 'groove'], w: 232, src: '/img/set2.webp' },
  { name: 'Match point, then patio', ids: ['define', 'aligntank', 'tennis'], w: 316, src: '/img/set3.webp' },
  { name: 'Loop around Lady Bird Lake', ids: ['swiftly', 'short'], w: 284, src: '/img/set4.webp' }
];
// The size of piece p that fits someone who wears numeric size n
export const fit = (p, n) => p.sizes === ONE ? 'One size' : p.sizes === DUAL ? DUAL[+n <= 4 ? 0 : +n <= 8 ? 1 : 2] : n;
