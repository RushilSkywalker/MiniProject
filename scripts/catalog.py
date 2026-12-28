"""Phase 2 catalog rules shared by generation and validation. Prices are INR."""

from dataclasses import dataclass
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / "dataset"
SEED = 2026

# Each profile bounds the price and the allowed combinations of specifications.
@dataclass(frozen=True)
class Profile:
    low: int
    high: int
    options: dict


def profile(low, high, **specs):
    return Profile(low, high, {
        key: value if isinstance(value, tuple) else (value,)
        for key, value in specs.items()
    })


@dataclass(frozen=True)
class Category:
    name: str
    count: int
    brands: tuple
    warranties: tuple
    profiles: tuple


BOTH = ("Yes", "No")
COLORS = ("Black", "Navy", "Grey", "Olive", "White", "Maroon")
YEAR = (12, 24)
CATEGORIES = (
    Category("Smartphones", 110, ("Novexa", "Orivox", "Lunavo", "Veltara"), YEAR, (
        profile(7499, 16999, ram=(4, 6, 8), storage=(64, 128), fiveG=BOTH,
                screen=(6, 6.5), panel=("LCD", "AMOLED")),
        profile(17000, 32999, ram=(6, 8, 12), storage=(128, 256), fiveG="Yes",
                screen=(6.5, 6.7), panel="AMOLED"),
        profile(33000, 84999, ram=(8, 12, 16), storage=(256, 512), fiveG="Yes",
                screen=(6.1, 6.7), panel=("AMOLED", "OLED")),
    )),
    Category("Laptops", 100, ("WorkBook", "CreatorBook", "EverydayBook", "UltraBook"), YEAR, (
        profile(22999, 44999, ram=(4, 8), storage=512, drive=("HDD", "SSD"),
                processor=("Vale 3", "Finch 3"), screen=(14, 15.6)),
        profile(45000, 80000, ram=(8, 16, 32), storage=(512, 1024), drive="SSD",
                processor=("Vale 5", "Finch 5", "Vale 7"), screen=(13, 14, 15, 15.6)),
        profile(80001, 159999, ram=(16, 32, 64), storage=(1024, 2048), drive="SSD",
                processor=("Vale 7", "Finch 7", "Vale 9"), screen=(14, 16, 17)),
    )),
    Category("Headphones", 90, ("SoundWave", "BeatLite", "QuietStudio", "Timbrix"), YEAR, (
        profile(699, 3499, fit=("On-ear", "Over-ear"), wireless="No",
                noiseCancellation="No", connector="3.5 mm"),
        profile(1499, 5999, fit=("On-ear", "Over-ear"), wireless="Yes",
                noiseCancellation=BOTH, battery=(20, 24, 30, 40), connector="Bluetooth"),
        profile(6000, 24999, fit="Over-ear", wireless="Yes", noiseCancellation="Yes",
                battery=(30, 40, 50, 60), connector="Bluetooth"),
    )),
    Category("Earbuds", 70, ("Auralyn", "Chimerae", "Notebud", "Echovio"), (6, 12), (
        profile(799, 2999, fit="In-ear", wireless="Yes", noiseCancellation="No",
                battery=(4, 5, 6), water=("IPX4", "IPX5")),
        profile(3000, 13999, fit="In-ear", wireless="Yes", noiseCancellation="Yes",
                battery=(6, 7, 8, 9), water=("IPX5", "IPX6", "IPX7")),
    )),
    Category("Smartwatches", 70, ("Wristova", "Movelta", "Paceora", "Timeleaf"), YEAR, (
        profile(1499, 4999, gps=BOTH, heartRate="Yes", battery=(72, 96, 120),
                screen=(1.4, 1.6, 1.8), water=("IPX6", "IPX7")),
        profile(5000, 24999, gps="Yes", heartRate="Yes", battery=(48, 72, 168, 240),
                screen=(1.6, 1.8, 2), water=("IPX7", "IPX8")),
    )),
    Category("Televisions", 60, ("Lumivale", "Pixora", "Brightmere"), YEAR, (
        profile(9999, 23999, screen=(32, 40, 43), resolution=("HD", "Full HD"),
                panel="LED", refresh=60),
        profile(24000, 69999, screen=(43, 50, 55, 65), resolution="4K",
                panel=("LED", "QLED"), refresh=(60, 90, 120)),
        profile(70000, 179999, screen=(55, 65, 75), resolution="4K",
                panel=("OLED", "QLED"), refresh=(120, 144)),
    )),
    Category("Cameras", 55, ("Prismarc", "Lenswell", "Focaro"), YEAR, (
        profile(15999, 37999, sensor="1-inch", megapixels=(16, 20), video=("Full HD", "4K")),
        profile(38000, 89999, sensor=("APS-C", "Micro Four Thirds"),
                megapixels=(20, 24, 26), video="4K"),
        profile(90000, 239999, sensor="Full frame", megapixels=(24, 33, 45), video=("4K", "6K")),
    )),
    Category("Gaming accessories", 60, ("Arcgrid", "Playcrest", "Joyhaven"), (6, 12), (
        profile(999, 7499, kind=("Gamepad", "Arcade stick"), platform=("PC", "Console", "Mobile"),
                connector=("USB-C", "Bluetooth"), color=COLORS),
        profile(6999, 34999, kind=("Racing wheel", "Flight stick"), platform=("PC", "Console"),
                connector="USB-A", color=("Black", "Grey")),
    )),
    Category("Computer accessories", 70, ("Keylark", "Docktree", "Portiva"), YEAR, (
        profile(399, 2999, kind=("Mouse", "Keyboard", "Number pad"), wireless="No",
                connector=("USB-A", "USB-C"), color=COLORS),
        profile(799, 7999, kind=("Mouse", "Keyboard", "Trackball"), wireless="Yes",
                connector=("Bluetooth", "USB receiver"), color=COLORS),
        profile(1199, 10999, kind=("Webcam", "USB hub", "Dock"), wireless="No",
                connector="USB-C", color=("Black", "Grey")),
    )),
    Category("Tablets", 55, ("Slatena", "Inkvue", "Tabwell"), YEAR, (
        profile(7999, 22999, screen=(8, 9, 10), storage=(64, 128), ram=(4, 6), stylus=BOTH),
        profile(23000, 79999, screen=(10.5, 11, 12.9), storage=(128, 256, 512),
                ram=(8, 12, 16), stylus="Yes"),
    )),
    Category("Speakers", 55, ("Boomora", "Roomtone", "Bassfield"), YEAR, (
        profile(799, 5499, output=(5, 10, 15, 20), bluetooth="Yes", portable="Yes",
                battery=(6, 8, 10, 12, 16)),
        profile(5500, 34999, output=(40, 60, 80, 100, 120), bluetooth=BOTH, portable="No"),
    )),
    Category("Home appliances", 65, ("Hearthlyne", "Homvero", "Cooknook"), (12, 24, 36), (
        profile(799, 3299, kind="Electric kettle", capacity=(1, 1.5, 1.7, 2), power=(1000, 1200, 1500)),
        profile(2999, 11999, kind="Air fryer", capacity=(3, 4, 5, 6), power=(1200, 1400, 1600, 1800)),
        profile(5499, 21999, kind="Microwave", capacity=(17, 20, 23, 28, 32), power=(1100, 1300, 1500)),
    )),
    Category("Footwear", 50, ("Soletrail", "Stridebay", "Lacewind"), (3, 6), (
        profile(799, 4999, kind="Trainers", size=tuple(range(4, 13)),
                activity=("Running", "Walking", "Gym"), material=("Mesh", "Knit"), color=COLORS),
        profile(2499, 10999, kind="Boots", size=tuple(range(5, 13)), activity="Hiking",
                material=("Leather", "Synthetic"), color=COLORS),
    )),
    Category("Backpacks", 45, ("Trekloom", "Carryfen", "Packrove"), (6, 12, 24), (
        profile(499, 2499, capacity=(15, 18, 20, 22), compartment=(13, 14),
                waterproof="No", material=("Polyester", "Canvas"), color=COLORS),
        profile(1499, 6999, capacity=(24, 26, 28, 30, 35, 40), compartment=(15.6, 16, 17),
                waterproof=BOTH, material=("Polyester", "Nylon"), color=COLORS),
    )),
    Category("Fitness equipment", 45, ("Liftvale", "Flexforge", "Repnova"), (6, 12), (
        profile(399, 4999, kind="Dumbbell", weight=(1, 2, 3, 4, 5, 7.5, 10, 12.5),
                material=("Iron", "Rubber-coated steel")),
        profile(399, 2999, kind="Resistance band", resistance=("Light", "Medium", "Heavy", "Extra heavy"),
                material=("Latex", "Fabric"), color=COLORS),
        profile(999, 6499, kind="Kettlebell", weight=(4, 6, 8, 10, 12, 16, 20), material="Iron"),
    )),
)

# Display labels and canonical units for normalized feature keys.
UNITS = {
    "ram": ("RAM", "GB"), "storage": ("storage", "GB"), "screen": ("screen", "in"),
    "battery": ("battery life", "h"), "refresh": ("refresh rate", "Hz"),
    "megapixels": ("resolution", "MP"), "output": ("output", "W"),
    "power": ("power consumption", "W"), "capacity": ("capacity", "L"),
    "compartment": ("laptop compartment", "in"), "size": ("shoe size", "UK"),
    "weight": ("weight", "kg"),
}
FLAGS = {
    "fiveG": "5G", "wireless": "Wireless", "noiseCancellation": "Noise cancellation",
    "gps": "GPS", "heartRate": "Heart-rate monitoring", "stylus": "Stylus support",
    "bluetooth": "Bluetooth audio", "portable": "Portable", "waterproof": "Waterproof",
}
NEGATIVE = {
    "fiveG": "4G only", "wireless": "Wired", "noiseCancellation": "No noise cancellation",
    "gps": "No GPS", "stylus": "No stylus support", "bluetooth": "No Bluetooth audio",
    "portable": "Stationary", "waterproof": "Non-waterproof",
}
LABELS = {
    "drive": "storage type", "panel": "display", "processor": "processor", "fit": "fit",
    "connector": "connection", "water": "water resistance", "resolution": "resolution",
    "sensor": "sensor", "video": "video", "platform": "compatibility", "color": "colour",
    "kind": "product type", "activity": "activity", "material": "material",
    "resistance": "resistance",
}


def feature_name(key, value):
    if key in UNITS:
        label, unit = UNITS[key]
        if key == "size":
            return f"UK size {value}"
        return f"{value} {unit} {label}"
    if key in FLAGS:
        return FLAGS[key] if value == "Yes" else NEGATIVE[key]
    if key in ("kind", "drive"):
        return value
    return f"{value} {LABELS[key]}"


# Each table has an explicit column order, including when a value is null.
FIELDS = {
    "categories": ("id", "name"),
    "brands": ("id", "name", "categoryId"),
    "sellers": ("id", "name", "city", "rating"),
    "products": ("id", "name", "categoryId", "brandId", "sellerId", "originalPrice",
                 "price", "discountPercent", "rating", "reviewCount", "inStock",
                 "warrantyMonths", "description"),
    "features": ("id", "key", "name", "numberValue", "textValue", "unit"),
    "reviews": ("id", "productId", "rating", "title", "text", "verifiedPurchase"),
    "product_features": ("productId", "featureId"),
}
