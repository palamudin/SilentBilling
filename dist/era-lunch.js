import {LUNCHES,lunchFor} from './shift.js';

// This US-inspired canteen menu is art direction. Time changes the menu,
// not the three established game balance profiles.
const CANTEENS=[
 [['Tomato soup & crackers','A mug of soup from the lunch counter.'],['Egg salad on rye','Wrapped in wax paper, with a pickle spear.'],['Beans on toast','The hot blue-plate special.']],
 [['Carrot & barley soup','A thermos lunch for the wartime shift.'],['Cheese & pickle sandwich','A simple packed lunch on brown bread.'],['Lentil & potato stew','A meatless canteen plate that goes a long way.']],
 [['Cottage cheese & fruit','A chilled lunch-counter plate.'],['Tuna melt','Griddled white bread, tuna and American cheese.'],['Meatloaf tray dinner','An oven-ready aluminum tray with mash and peas.']],
 [['Cup of consommé','A light first course off the cafeteria line.'],['Chicken salad on a roll','A paper-wrapped sandwich and slaw.'],['Chili con carne','A hot bowl from the steam table.']],
 [['Grapefruit & yogurt','A small desk lunch for the afternoon shift.'],['Quiche & side salad','A café slice, served cold at the desk.'],['Chickpea casserole','A hefty helping from the whole-foods counter.']],
 [['Fruit cup & crackers','A quick bite between phone calls.'],['Microwave pasta tray','A single-serve tray from the break-room freezer.'],['Loaded baked potato','Cheese, sour cream and a big spoon of beans.']],
 [['Bagel & cream cheese','An easy deli stop on the way in.'],['Turkey club','A stacked deli sandwich in a paper bag.'],['Burrito supreme','The oversized foil-wrapped lunch special.']],
 [['Garden salad to go','A clear clamshell from the downstairs café.'],['Chicken Caesar wrap','Grab-and-go from the office sandwich fridge.'],['Takeout tikka & rice','A full lunch combo in a takeaway tray.']],
 [['Avocado toast','A café slice with lemon and cracked pepper.'],['Chicken poke-style bowl','A rice bowl ordered from the counter.'],['Black bean & grain bowl','The build-your-own bowl with every topping.']],
 [['Miso & edamame cup','A small pickup order from downstairs.'],['Rainbow lunch bowl','A meal-prep bowl of grains, greens and chicken.'],['Loaded plant-protein wrap','A delivery lunch with beans and roasted vegetables.']],
];
export function decadeIndex(index){return Math.max(0,Math.min(9,Math.floor((index||0)/10)));}
export function decadeLabel(index){return (1930+10*decadeIndex(index))+'s';}
export function isDecadeChange(index,next){return decadeIndex(index)!==decadeIndex(next);}
const menus=CANTEENS.map(cards=>Object.freeze(LUNCHES.map((profile,i)=>{
 const [name,note]=cards[i];
 return Object.freeze({...profile,name,note});
})));
export function lunchMenu(index){return menus[decadeIndex(index)];}
export function periodLunch(index,id){return lunchMenu(index).find(l=>l.id===id)??lunchFor(id);}
