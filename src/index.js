const fs = require("fs");
const path = require("path");
const readline = require("readline");

const MATERIALS_PATH = path.join(__dirname, "..", "data", "materials.json");
const OUTPUT_PATH = path.join(__dirname, "..", "order.json");

const REGIONS = [
  { code: "spb", name: "Санкт-Петербург" },
  { code: "msk", name: "Москва" },
  { code: "krd", name: "Краснодар" }
];

function loadMaterials() {
  const raw = fs.readFileSync(MATERIALS_PATH, "utf-8");
  const items = JSON.parse(raw);
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error("Каталог материалов пуст или поврежден.");
  }
  return items;
}

function createInterface() {
  return readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });
}

function ask(rl, question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => resolve(answer.trim()));
  });
}

function printRegions() {
  console.log("\nВыберите регион:");
  REGIONS.forEach((region, index) => {
    console.log(`${index + 1}. ${region.name}`);
  });
}

function printMaterials(materials, regionCode) {
  console.log("\nДоступные материалы:");
  materials.forEach((item, index) => {
    console.log(
      `${index + 1}. ${item.name} | Категория: ${item.category} | Цена: ${item.prices[regionCode]}`
    );
  });
}

function getCheapestInCategory(materials, category, regionCode) {
  const inCategory = materials.filter((m) => m.category === category);
  return inCategory.reduce((cheapest, current) => {
    if (!cheapest) return current;
    return current.prices[regionCode] < cheapest.prices[regionCode] ? current : cheapest;
  }, null);
}

function buildRetentionOffer(materials, selectedMaterial, regionCode) {
  const cheapest = getCheapestInCategory(materials, selectedMaterial.category, regionCode);
  const selectedPrice = selectedMaterial.prices[regionCode];

  if (!cheapest) {
    return {
      type: "none",
      finalMaterial: selectedMaterial,
      finalPrice: selectedPrice,
      message: "Не удалось сформировать альтернативное предложение."
    };
  }

  if (cheapest.id !== selectedMaterial.id) {
    return {
      type: "analogue",
      finalMaterial: cheapest,
      finalPrice: cheapest.prices[regionCode],
      message: `Предлагаем более дешевый аналог: "${cheapest.name}" за ${cheapest.prices[regionCode]}.`
    };
  }

  const discountedPrice = Number((selectedPrice * 0.95).toFixed(2));
  return {
    type: "discount",
    finalMaterial: selectedMaterial,
    finalPrice: discountedPrice,
    message: `Текущий товар уже самый дешевый в категории. Предлагаем скидку 5%: ${discountedPrice}.`
  };
}

function saveOrder({ region, selectedMaterial, offer, acceptedInitially, acceptedAfterOffer }) {
  const order = {
    createdAt: new Date().toISOString(),
    region: region.name,
    selectedProduct: {
      id: selectedMaterial.id,
      name: selectedMaterial.name,
      category: selectedMaterial.category
    },
    initialPrice: selectedMaterial.prices[region.code],
    acceptedInitially,
    retentionOffer: offer
      ? {
          type: offer.type,
          product: {
            id: offer.finalMaterial.id,
            name: offer.finalMaterial.name,
            category: offer.finalMaterial.category
          },
          finalPrice: offer.finalPrice
        }
      : null,
    acceptedAfterOffer: acceptedAfterOffer ?? null
  };

  fs.writeFileSync(OUTPUT_PATH, JSON.stringify(order, null, 2), "utf-8");
  console.log(`\nЗаявка сохранена в файл: ${OUTPUT_PATH}`);
}

async function selectRegion(rl) {
  while (true) {
    printRegions();
    const input = await ask(rl, "Введите номер региона: ");
    const number = Number(input);
    if (Number.isInteger(number) && number >= 1 && number <= REGIONS.length) {
      return REGIONS[number - 1];
    }
    console.log("Некорректный ввод. Повторите.");
  }
}

async function selectMaterial(rl, materials, regionCode) {
  while (true) {
    printMaterials(materials, regionCode);
    const input = await ask(rl, "Введите номер товара: ");
    const number = Number(input);
    if (Number.isInteger(number) && number >= 1 && number <= materials.length) {
      return materials[number - 1];
    }
    console.log("Некорректный ввод. Повторите.");
  }
}

async function askYesNo(rl, question) {
  while (true) {
    const input = (await ask(rl, question)).toLowerCase();
    if (input === "y" || input === "n") {
      return input;
    }
    console.log("Введите только y или n.");
  }
}

async function main() {
  const materials = loadMaterials();
  const rl = createInterface();

  try {
    console.log("=== Формирование заявки на строительные материалы ===");

    const region = await selectRegion(rl);
    const selectedMaterial = await selectMaterial(rl, materials, region.code);
    const selectedPrice = selectedMaterial.prices[region.code];

    console.log("\nВаш заказ:");
    console.log(`Товар: ${selectedMaterial.name}`);
    console.log(`Категория: ${selectedMaterial.category}`);
    console.log(`Регион: ${region.name}`);
    console.log(`Цена: ${selectedPrice}`);

    const firstDecision = await askYesNo(rl, "\nОформляем заявку? (y/n): ");

    if (firstDecision === "y") {
      saveOrder({
        region,
        selectedMaterial,
        offer: null,
        acceptedInitially: true
      });
      console.log("Заявка успешно оформлена.");
      return;
    }

    const offer = buildRetentionOffer(materials, selectedMaterial, region.code);
    console.log(`\n${offer.message}`);

    const secondDecision = await askYesNo(rl, "Оформляем заявку по конечному предложению? (y/n): ");

    if (secondDecision === "y") {
      saveOrder({
        region,
        selectedMaterial,
        offer,
        acceptedInitially: false,
        acceptedAfterOffer: true
      });
      console.log("Заявка успешно оформлена по конечному предложению.");
      return;
    }

    saveOrder({
      region,
      selectedMaterial,
      offer,
      acceptedInitially: false,
      acceptedAfterOffer: false
    });
    console.log("Пользователь отказался от оформления заявки.");
  } catch (error) {
    console.error("Ошибка:", error.message);
  } finally {
    rl.close();
  }
}

main();
