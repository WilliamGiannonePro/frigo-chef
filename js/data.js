// Données de référence : ingrédients FR <-> EN, ustensiles, produits de base.

// [nom français, clé anglaise (utilisée pour comparer aux recettes), unité par défaut, synonymes anglais...]
const RAW = `
oeuf|egg|pcs|eggs
lait|milk|ml
beurre|butter|g|unsalted butter,salted butter
crème fraîche|cream|ml|double cream,single cream,heavy cream,creme fraiche,sour cream,whipping cream
crème liquide|cream|ml
yaourt|yogurt|g|yoghurt,greek yogurt,natural yogurt
fromage|cheese|g
fromage râpé|grated cheese|g|cheddar,cheese
gruyère|gruyere|g|cheese,cheddar
emmental|emmental|g|cheese,cheddar
parmesan|parmesan|g|parmesan cheese,parmigiano
mozzarella|mozzarella|g
cheddar|cheddar|g|cheese
feta|feta|g|feta cheese
chèvre|goat cheese|g|goats cheese
ricotta|ricotta|g
mascarpone|mascarpone|g
fromage frais|cream cheese|g|soft cheese
pâtes|pasta|g|spaghetti,penne,macaroni,fusilli,tagliatelle,linguine,lasagne sheets,rigatoni,farfalle
spaghetti|spaghetti|g|pasta
tagliatelles|tagliatelle|g|pasta
lasagnes|lasagne sheets|g|lasagne,pasta
nouilles|noodles|g|egg noodles,rice noodles
riz|rice|g|basmati rice,long grain rice,jasmine rice,arborio rice,risotto rice,white rice,brown rice
semoule|couscous|g|semolina
quinoa|quinoa|g
lentilles|lentils|g|red lentils,green lentils,puy lentils
pois chiches|chickpeas|g
haricots rouges|kidney beans|g|red kidney beans
haricots blancs|white beans|g|cannellini beans,haricot beans,butter beans
farine|flour|g|plain flour,self-raising flour,all purpose flour,bread flour
maïzena|cornflour|g|cornstarch,corn starch
sucre|sugar|g|caster sugar,granulated sugar,white sugar
sucre roux|brown sugar|g|light brown sugar,dark brown sugar,muscovado sugar,demerara sugar
sucre glace|icing sugar|g|powdered sugar
miel|honey|g
levure chimique|baking powder|g
bicarbonate|bicarbonate of soda|g|baking soda
levure boulangère|yeast|g|dried yeast,fast action yeast
chocolat|chocolate|g|dark chocolate,milk chocolate,plain chocolate
cacao|cocoa|g|cocoa powder
vanille|vanilla|ml|vanilla extract,vanilla essence,vanilla pod
pain|bread|pcs|baguette,white bread,bread slices
chapelure|breadcrumbs|g
huile|oil|ml|vegetable oil,sunflower oil
huile d'olive|olive oil|ml|extra virgin olive oil
vinaigre|vinegar|ml|white wine vinegar,red wine vinegar,cider vinegar,balsamic vinegar
sel|salt|g|sea salt
poivre|pepper|g|black pepper,ground black pepper
eau|water|ml
moutarde|mustard|g|dijon mustard,english mustard,wholegrain mustard
ketchup|ketchup|g|tomato ketchup
mayonnaise|mayonnaise|g
sauce soja|soy sauce|ml|dark soy sauce,light soy sauce
sauce tomate|tomato sauce|g|passata,tomato puree,chopped tomatoes,tomato passata
concentré de tomate|tomato puree|g|tomato paste
tomates en conserve|chopped tomatoes|g|canned tomatoes,tinned tomatoes,plum tomatoes
bouillon|stock|ml|chicken stock,beef stock,vegetable stock,stock cube
cube de bouillon|stock cube|pcs|stock,chicken stock,beef stock,vegetable stock
lait de coco|coconut milk|ml|coconut cream
vin blanc|white wine|ml
vin rouge|red wine|ml
poulet|chicken|g|chicken breast,chicken breasts,chicken thighs,chicken legs,whole chicken
blanc de poulet|chicken breast|g|chicken breasts,chicken
cuisse de poulet|chicken thighs|g|chicken legs,chicken
boeuf|beef|g|beef brisket,stewing beef,beef fillet,braising steak
steak|steak|g|beef,sirloin steak,rump steak
viande hachée|minced beef|g|beef mince,ground beef,mince
porc|pork|g|pork chops,pork shoulder,pork belly,pork loin
jambon|ham|g|cooked ham
lardons|bacon|g|smoked bacon,streaky bacon,pancetta,bacon lardons
bacon|bacon|g
saucisse|sausages|pcs|sausage,pork sausages
chorizo|chorizo|g
agneau|lamb|g|lamb leg,lamb shoulder,lamb mince,minced lamb
dinde|turkey|g|turkey mince
canard|duck|g|duck breast
saumon|salmon|g|salmon fillets,salmon fillet,smoked salmon
thon|tuna|g|tinned tuna
cabillaud|cod|g|white fish,cod fillets
poisson blanc|white fish|g|cod,haddock,white fish fillets
crevettes|prawns|g|king prawns,shrimp,tiger prawns
moules|mussels|g
tofu|tofu|g
pomme de terre|potatoes|g|potato,new potatoes,floury potatoes,baby potatoes
patate douce|sweet potato|g|sweet potatoes
carotte|carrots|pcs|carrot
oignon|onion|pcs|onions,red onion,brown onion,white onion,yellow onion
échalote|shallots|pcs|shallot
ail|garlic|pcs|garlic clove,garlic cloves
poireau|leek|pcs|leeks
tomate|tomatoes|pcs|tomato,cherry tomatoes,plum tomatoes
tomates cerises|cherry tomatoes|g|tomatoes
courgette|courgette|pcs|courgettes,zucchini
aubergine|aubergine|pcs|aubergines,eggplant
poivron|bell pepper|pcs|red pepper,green pepper,yellow pepper,peppers,red bell pepper,green bell pepper
piment|chilli|pcs|red chilli,green chilli,chillies,chili,chilli flakes,chilli powder
concombre|cucumber|pcs
salade|lettuce|pcs|iceberg lettuce,little gem lettuce,salad leaves,romaine
épinards|spinach|g|baby spinach
brocoli|broccoli|g
chou-fleur|cauliflower|g
chou|cabbage|g|white cabbage,red cabbage,savoy cabbage
champignons|mushrooms|g|mushroom,chestnut mushrooms,button mushrooms
petits pois|peas|g|frozen peas,garden peas
haricots verts|green beans|g|fine beans
maïs|sweetcorn|g|corn,sweet corn
céleri|celery|pcs|celery stick,celery sticks
avocat|avocado|pcs|avocados
citrouille|pumpkin|g|butternut squash,squash
courge|butternut squash|g|squash,pumpkin
betterave|beetroot|g
radis|radishes|g|radish
asperges|asparagus|g
fenouil|fennel|pcs
gingembre|ginger|g|fresh ginger,ground ginger
citron|lemon|pcs|lemons,lemon juice,lemon zest
citron vert|lime|pcs|limes,lime juice
orange|orange|pcs|oranges,orange juice,orange zest
pomme|apple|pcs|apples,bramley apples,granny smith,cooking apples
poire|pear|pcs|pears
banane|banana|pcs|bananas
fraise|strawberries|g|strawberry
framboise|raspberries|g|raspberry
myrtille|blueberries|g|blueberry
ananas|pineapple|g
mangue|mango|pcs
raisins secs|raisins|g|sultanas,currants
noix|walnuts|g|walnut
amandes|almonds|g|ground almonds,flaked almonds
noisettes|hazelnuts|g
cacahuètes|peanuts|g|peanut butter
beurre de cacahuète|peanut butter|g
noix de coco|coconut|g|desiccated coconut
olives|olives|g|black olives,green olives,kalamata olives
câpres|capers|g
cornichons|gherkins|g|pickles
persil|parsley|g|flat leaf parsley,fresh parsley
coriandre|coriander|g|cilantro,coriander leaves,ground coriander,coriander seeds
basilic|basil|g|fresh basil,basil leaves
menthe|mint|g|fresh mint
thym|thyme|g|fresh thyme,dried thyme
romarin|rosemary|g
laurier|bay leaf|pcs|bay leaves
ciboulette|chives|g
origan|oregano|g|dried oregano
herbes de provence|mixed herbs|g|dried herbs,herbes de provence
cumin|cumin|g|ground cumin,cumin seeds
curry|curry powder|g|curry paste,garam masala
paprika|paprika|g|smoked paprika
curcuma|turmeric|g|ground turmeric
cannelle|cinnamon|g|ground cinnamon,cinnamon stick
muscade|nutmeg|g|ground nutmeg
piment de cayenne|cayenne pepper|g
sauce worcestershire|worcestershire sauce|ml
pâte feuilletée|puff pastry|pcs|ready rolled puff pastry
pâte brisée|shortcrust pastry|pcs|pastry
pâte à pizza|pizza dough|pcs
tortillas|tortillas|pcs|tortilla,flour tortillas,wraps
`;

export const INGREDIENTS = RAW.trim().split('\n').map(l => {
  const [fr, en, unit, syn] = l.split('|');
  return { fr, en, unit, syn: syn ? syn.split(',') : [] };
});

// Produits de base considérés comme toujours disponibles (modifiable dans Réglages)
export const DEFAULT_STAPLES = ['salt', 'pepper', 'oil', 'olive oil', 'water', 'sugar', 'flour', 'butter', 'vinegar'];

// Ustensiles : id, libellé FR, mots-clés anglais qui le trahissent dans les étapes
export const UTENSILS = [
  { id: 'four', fr: 'Four', kw: ['oven', 'bake', 'baking', 'roast', 'preheat', 'gas mark', '°c', '°f', 'degrees'] },
  { id: 'plaques', fr: 'Plaques de cuisson', kw: ['boil', 'simmer', 'fry', 'saute', 'sauté', 'heat the oil', 'over a medium heat', 'over a high heat', 'over a low heat', 'hob'] },
  { id: 'poele', fr: 'Poêle', kw: ['frying pan', 'skillet', 'pan-fry', 'pan fry', 'fry'] },
  { id: 'casserole', fr: 'Casserole', kw: ['saucepan', 'boil', 'simmer', 'pot '] },
  { id: 'cocotte', fr: 'Cocotte / faitout', kw: ['casserole dish', 'dutch oven', 'large pot', 'stockpot', 'flameproof'] },
  { id: 'wok', fr: 'Wok', kw: ['wok', 'stir-fry', 'stir fry'] },
  { id: 'mixeur', fr: 'Mixeur / blender', kw: ['blender', 'blend', 'food processor', 'whizz', 'whiz', 'liquidise', 'liquidize', 'purée', 'puree'] },
  { id: 'batteur', fr: 'Batteur électrique', kw: ['electric whisk', 'electric mixer', 'stand mixer', 'hand mixer'] },
  { id: 'fouet', fr: 'Fouet', kw: ['whisk'] },
  { id: 'moule', fr: 'Moule à gâteau / plat à four', kw: ['cake tin', 'baking tin', 'baking dish', 'loaf tin', 'tart tin', 'ovenproof dish', 'roasting tin', 'springform', 'muffin tin'] },
  { id: 'plaque_four', fr: 'Plaque de four', kw: ['baking sheet', 'baking tray', 'oven tray'] },
  { id: 'rouleau', fr: 'Rouleau à pâtisserie', kw: ['rolling pin', 'roll out'] },
  { id: 'microondes', fr: 'Micro-ondes', kw: ['microwave'] },
  { id: 'grill', fr: 'Grill / barbecue', kw: ['grill', 'barbecue', 'bbq', 'griddle'] },
  { id: 'friteuse', fr: 'Friteuse', kw: ['deep fry', 'deep-fry', 'deep fat'] },
  { id: 'airfryer', fr: 'Airfryer', kw: ['air fryer', 'air-fryer'] },
  { id: 'mijoteuse', fr: 'Mijoteuse / slow cooker', kw: ['slow cooker'] },
  { id: 'autocuiseur', fr: 'Cocotte-minute / Cookeo', kw: ['pressure cooker', 'instant pot'] },
  { id: 'rape', fr: 'Râpe', kw: ['grate', 'grated'] },
  { id: 'thermometre', fr: 'Thermomètre de cuisson', kw: ['thermometer'] },
];

// Équivalences d'ustensiles : posséder l'un couvre l'autre
export const UTENSIL_COVERS = {
  plaques: ['plaques'],
  cocotte: ['casserole'],
  poele: ['wok'],
  autocuiseur: ['cocotte', 'mijoteuse'],
  four: ['grill'],
  batteur: ['fouet'],
};

// Classes ImageNet (reconnaissance photo) -> clé ingrédient
export const IMAGENET_FOOD = {
  'banana': 'banana', 'orange': 'orange', 'lemon': 'lemon', 'granny smith': 'apple', 'pineapple': 'pineapple',
  'strawberry': 'strawberries', 'pomegranate': null, 'fig': null, 'broccoli': 'broccoli', 'cauliflower': 'cauliflower',
  'cucumber': 'cucumber', 'bell pepper': 'bell pepper', 'mushroom': 'mushrooms', 'zucchini': 'courgette',
  'head cabbage': 'cabbage', 'artichoke': null, 'corn': 'sweetcorn', 'ear': 'sweetcorn', 'butternut squash': 'butternut squash',
  'acorn squash': 'butternut squash', 'spaghetti squash': 'butternut squash', 'french loaf': 'bread', 'bagel': 'bread',
  'custard apple': null, 'jackfruit': null, 'carbonara': 'pasta', 'guacamole': 'avocado', 'cheeseburger': null,
  'hotdog': 'sausages', 'pretzel': null, 'mashed potato': 'potatoes', 'meat loaf': 'minced beef', 'chocolate sauce': 'chocolate',
  'eggnog': 'egg', 'red wine': 'red wine', 'wine bottle': 'red wine', 'beer bottle': null, 'pop bottle': null,
};

// Catégories Open Food Facts -> clé ingrédient (testées dans l'ordre, la plus précise d'abord)
export const OFF_CATEGORIES = [
  ['en:eggs', 'egg'], ['en:chicken-eggs', 'egg'], ['en:milks', 'milk'], ['en:butters', 'butter'], ['en:creams', 'cream'],
  ['en:yogurts', 'yogurt'], ['en:grated-cheeses', 'grated cheese'], ['en:emmentaler', 'emmental'], ['en:parmigiano-reggiano', 'parmesan'],
  ['en:mozzarella', 'mozzarella'], ['en:goat-cheeses', 'goat cheese'], ['en:feta', 'feta'], ['en:cheeses', 'cheese'],
  ['en:spaghetti', 'spaghetti'], ['en:tagliatelle', 'tagliatelle'], ['en:lasagna', 'lasagne sheets'], ['en:noodles', 'noodles'], ['en:pastas', 'pasta'],
  ['en:rices', 'rice'], ['en:couscous', 'couscous'], ['en:semolinas', 'couscous'], ['en:quinoa', 'quinoa'], ['en:lentils', 'lentils'],
  ['en:chickpeas', 'chickpeas'], ['en:red-kidney-beans', 'kidney beans'], ['en:white-beans', 'white beans'],
  ['en:wheat-flours', 'flour'], ['en:flours', 'flour'], ['en:corn-starches', 'cornflour'], ['en:brown-sugars', 'brown sugar'],
  ['en:powdered-sugars', 'icing sugar'], ['en:sugars', 'sugar'], ['en:honeys', 'honey'], ['en:baking-powders', 'baking powder'],
  ['en:dark-chocolates', 'chocolate'], ['en:chocolates', 'chocolate'], ['en:cocoa-powders', 'cocoa'], ['en:breadcrumbs', 'breadcrumbs'],
  ['en:breads', 'bread'], ['en:extra-virgin-olive-oils', 'olive oil'], ['en:olive-oils', 'olive oil'], ['en:vegetable-oils', 'oil'],
  ['en:vinegars', 'vinegar'], ['en:mustards', 'mustard'], ['en:ketchup', 'ketchup'], ['en:mayonnaises', 'mayonnaise'],
  ['en:soy-sauces', 'soy sauce'], ['en:tomato-pastes', 'tomato puree'], ['en:tomato-sauces', 'tomato sauce'], ['en:canned-tomatoes', 'chopped tomatoes'],
  ['en:bouillon-cubes', 'stock cube'], ['en:broths', 'stock'], ['en:coconut-milks', 'coconut milk'], ['en:white-wines', 'white wine'], ['en:red-wines', 'red wine'],
  ['en:chicken-breasts', 'chicken breast'], ['en:chickens', 'chicken'], ['en:ground-beef', 'minced beef'], ['en:beef', 'beef'],
  ['en:hams', 'ham'], ['en:bacon', 'bacon'], ['en:lardons', 'bacon'], ['en:chorizos', 'chorizo'], ['en:sausages', 'sausages'], ['en:pork', 'pork'],
  ['en:salmons', 'salmon'], ['en:smoked-salmons', 'salmon'], ['en:tunas', 'tuna'], ['en:cods', 'cod'], ['en:shrimps', 'prawns'], ['en:tofu', 'tofu'],
  ['en:potatoes', 'potatoes'], ['en:carrots', 'carrots'], ['en:onions', 'onion'], ['en:garlic', 'garlic'], ['en:tomatoes', 'tomatoes'],
  ['en:spinachs', 'spinach'], ['en:peas', 'peas'], ['en:green-beans', 'green beans'], ['en:sweet-corns', 'sweetcorn'], ['en:mushrooms', 'mushrooms'],
  ['en:puff-pastries', 'puff pastry'], ['en:shortcrust-pastries', 'shortcrust pastry'], ['en:pizza-doughs', 'pizza dough'], ['en:tortillas', 'tortillas'],
  ['en:olives', 'olives'], ['en:peanut-butters', 'peanut butter'], ['en:almonds', 'almonds'], ['en:walnuts', 'walnuts'],
];
