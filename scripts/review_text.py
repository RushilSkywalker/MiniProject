"""Fictional, category-aware review prose. No customer data or network calls."""

# Situations, strengths and weaknesses. Keep claims applicable to all models
# in each category, including both wired and wireless variants.
CONTEXTS = {
    "Smartphones": (
        ("making video calls", "taking photos", "checking maps", "switching between apps"),
        ("the display is clear", "the touchscreen feels responsive", "the menus are easy to navigate"),
        ("the screen is hard to read outdoors", "the phone heats up", "the touch response lags")),
    "Laptops": (
        ("editing documents", "working from home", "studying", "joining online classes"),
        ("the keyboard feels comfortable", "apps open quickly", "the display is sharp"),
        ("the fan is distracting", "the keyboard feels cramped", "the screen has too much glare")),
    "Headphones": (
        ("listening to podcasts", "commuting", "watching films", "playing music"),
        ("voices sound clear", "the ear pads feel soft", "the bass is well balanced"),
        ("the headband feels tight", "the ear pads get warm", "the bass drowns out voices")),
    "Earbuds": (
        ("walking to work", "making calls", "listening to music", "travelling"),
        ("the fit feels secure", "the case fits in my pocket", "the sound stays clear"),
        ("one earbud keeps slipping out", "the connection drops", "the case is awkward to open")),
    "Smartwatches": (
        ("walking", "tracking workouts", "checking my steps", "running errands"),
        ("the strap feels comfortable", "the screen is easy to read", "the controls are intuitive"),
        ("the strap rubs against my wrist", "the display is dim", "the menus feel sluggish")),
    "Televisions": (
        ("watching cricket", "playing films", "watching the news", "streaming shows"),
        ("the picture is crisp", "the colours look natural", "dialogue sounds clear"),
        ("the remote responds slowly", "dark scenes look washed out", "the sound is thin")),
    "Cameras": (
        ("taking portraits", "photographing birds", "shooting video", "taking family photos"),
        ("the grip feels secure", "the controls are easy to reach", "the colours look accurate"),
        ("the menu is confusing", "the focus hunts indoors", "the controls are fiddly")),
    "Gaming accessories": (
        ("playing after work", "gaming with friends", "practising", "playing on weekends"),
        ("the controls feel precise", "the grip feels comfortable", "the response is quick"),
        ("the controls stick", "the grip feels awkward", "the input delay is noticeable")),
    "Computer accessories": (
        ("working at my desk", "studying", "working from home", "using my laptop"),
        ("setup takes very little time", "the connection is stable", "the housing feels sturdy"),
        ("setup is confusing", "the connection drops", "the housing feels flimsy")),
    "Tablets": (
        ("reading textbooks", "watching lectures", "browsing the web", "reading comics"),
        ("text looks crisp", "the screen is bright", "scrolling feels smooth"),
        ("the screen reflects light", "the tablet feels heavy", "scrolling is slow")),
    "Speakers": (
        ("listening to music", "hosting friends", "playing podcasts", "watching movies"),
        ("vocals sound natural", "the volume controls are simple", "the bass sounds full"),
        ("the sound distorts at high volume", "the bass is weak", "voices sound muffled")),
    "Home appliances": (
        ("preparing breakfast", "using it in a small kitchen", "preparing dinner", "cooking at home"),
        ("the controls are simple", "it heats up quickly", "cleanup is easy"),
        ("the controls are hard to read", "it takes too long to heat up", "cleaning is awkward")),
    "Footwear": (
        ("walking outdoors", "taking long walks", "running errands", "walking to work"),
        ("the sole grips well", "the fit is comfortable", "the cushioning feels supportive"),
        ("the heel rubs", "the toe area feels tight", "the sole feels stiff")),
    "Backpacks": (
        ("carrying books", "taking the train", "commuting", "carrying my laptop"),
        ("the straps feel comfortable", "the compartments are spacious", "the stitching feels strong"),
        ("the zip catches", "the shoulder straps dig in", "the laptop pocket feels tight")),
    "Fitness equipment": (
        ("warming up", "doing strength exercises", "training at home", "working out"),
        ("it feels sturdy", "it is easy to store", "the finish feels smooth"),
        ("the finish feels rough", "it is awkward to hold", "the material shows wear quickly")),
}

TITLES = {
    1: ("Would return it", "Disappointing purchase", "Too many issues", "Would avoid"),
    2: ("Below expectations", "Needs improvement", "Hard to recommend", "Poor value"),
    3: ("A mixed experience", "Fine for occasional use", "Average overall", "Some room to improve"),
    4: ("Good everyday choice", "Happy with it", "Worth the price", "A solid purchase"),
    5: ("Would buy again", "Excellent value", "Just what I needed", "Very impressed"),
}
CLOSINGS = {
    1: ("I regret buying it.", "I plan to return it.", "I would choose a different model.", "I cannot recommend it."),
    2: ("I expected better.", "It needs more work.", "I was hoping for more.", "It falls short for the price."),
    3: ("It is acceptable for the price.", "I am undecided.", "It does the basics.", "I might shop around next time."),
    4: ("It suits me well.", "I would recommend it.", "It feels fairly priced.", "Overall I am satisfied."),
    5: ("I would buy it again.", "It exceeded my expectations.", "It is excellent value.", "I am very happy with it."),
}
TIMES = ("a few days", "one week", "two weeks", "a month", "six weeks", "two months", "three months")


def review_copy(rng, category, name, stars):
    situations, strengths, weaknesses = CONTEXTS[category]
    use = rng.choice(situations)
    duration = rng.choice(TIMES)
    strength, weakness = rng.choice(strengths), rng.choice(weaknesses)
    detail = strength if stars >= 4 else weakness
    if stars == 3:
        detail = f"{strength}, but {weakness}"
    intro = rng.choice((
        f"I bought the {name} for {use}.",
        f"I have used the {name} for {duration}.",
        f"After {duration} of {use}, I have a feel for the {name}.",
        f"I tried the {name} while {use}.",
        f"The {name} has been part of my routine for {duration}.",
        f"I spent {duration} using the {name} for {use}.",
    ))
    return rng.choice(TITLES[stars]), f"{intro} {detail.capitalize()}. {rng.choice(CLOSINGS[stars])}"
