// Map definition schema — map-agnostic, supports custom SVG paths
export interface MapTerritoryDef {
  id: string
  name: string
  // Approximate center position (0-1000 coordinate space, will be scaled to viewport)
  x: number
  y: number
  // SVG path for territory shape (null = use circle placeholder)
  svgPath?: string
  neighbors: string[]
  continent: string
}

export interface MapDef {
  id: string
  name: string
  viewBox: { width: number; height: number }
  territories: MapTerritoryDef[]
  continentColors: Record<string, string> // continent → fill color (unowned)
}

// Placeholder positions — classic Risk 42 territories in world-map layout
// Coordinate space: 1000x500, roughly matching Mercator projection
export const CLASSIC_RISK_MAP: MapDef = {
  id: 'classic',
  name: 'Classic World',
  viewBox: { width: 1000, height: 500 },
  continentColors: {
    'North America': '#4a90d9',
    'South America': '#d94a7b',
    'Europe': '#4ad9a0',
    'Africa': '#d9a04a',
    'Asia': '#d94a4a',
    'Australia': '#a04ad9',
  },
  territories: [
    // North America (left side, top)
    { id: 'alaska', name: 'Alaska', x: 120, y: 65, neighbors: ['northwest-territory', 'alberta', 'kamchatka'], continent: 'North America' },
    { id: 'northwest-territory', name: 'NW Territory', x: 195, y: 85, neighbors: ['alaska', 'alberta', 'ontario', 'greenland'], continent: 'North America' },
    { id: 'alberta', name: 'Alberta', x: 180, y: 130, neighbors: ['alaska', 'northwest-territory', 'ontario', 'western-us'], continent: 'North America' },
    { id: 'ontario', name: 'Ontario', x: 230, y: 115, neighbors: ['northwest-territory', 'alberta', 'western-us', 'eastern-us', 'quebec', 'greenland'], continent: 'North America' },
    { id: 'greenland', name: 'Greenland', x: 310, y: 60, neighbors: ['northwest-territory', 'ontario', 'quebec', 'iceland'], continent: 'North America' },
    { id: 'western-us', name: 'W. United States', x: 160, y: 175, neighbors: ['alberta', 'ontario', 'eastern-us', 'central-america'], continent: 'North America' },
    { id: 'eastern-us', name: 'E. United States', x: 225, y: 165, neighbors: ['ontario', 'western-us', 'central-america', 'quebec'], continent: 'North America' },
    { id: 'central-america', name: 'Central America', x: 185, y: 220, neighbors: ['western-us', 'eastern-us', 'venezuela'], continent: 'North America' },
    { id: 'quebec', name: 'Quebec', x: 275, y: 120, neighbors: ['ontario', 'eastern-us', 'greenland'], continent: 'North America' },

    // South America (left-center, bottom)
    { id: 'venezuela', name: 'Venezuela', x: 225, y: 275, neighbors: ['central-america', 'peru', 'brazil'], continent: 'South America' },
    { id: 'peru', name: 'Peru', x: 220, y: 330, neighbors: ['venezuela', 'brazil', 'argentina'], continent: 'South America' },
    { id: 'brazil', name: 'Brazil', x: 280, y: 310, neighbors: ['venezuela', 'peru', 'argentina', 'north-africa'], continent: 'South America' },
    { id: 'argentina', name: 'Argentina', x: 250, y: 395, neighbors: ['peru', 'brazil'], continent: 'South America' },

    // Europe (center-top)
    { id: 'iceland', name: 'Iceland', x: 390, y: 55, neighbors: ['greenland', 'great-britain', 'scandinavia'], continent: 'Europe' },
    { id: 'great-britain', name: 'Great Britain', x: 430, y: 95, neighbors: ['iceland', 'scandinavia', 'northern-europe', 'western-europe'], continent: 'Europe' },
    { id: 'scandinavia', name: 'Scandinavia', x: 490, y: 65, neighbors: ['iceland', 'great-britain', 'northern-europe', 'ukraine'], continent: 'Europe' },
    { id: 'northern-europe', name: 'N. Europe', x: 480, y: 120, neighbors: ['great-britain', 'scandinavia', 'ukraine', 'southern-europe', 'western-europe'], continent: 'Europe' },
    { id: 'western-europe', name: 'W. Europe', x: 435, y: 155, neighbors: ['great-britain', 'northern-europe', 'southern-europe', 'north-africa'], continent: 'Europe' },
    { id: 'southern-europe', name: 'S. Europe', x: 490, y: 165, neighbors: ['northern-europe', 'western-europe', 'ukraine', 'north-africa', 'egypt', 'middle-east'], continent: 'Europe' },
    { id: 'ukraine', name: 'Ukraine', x: 535, y: 110, neighbors: ['scandinavia', 'northern-europe', 'southern-europe', 'middle-east', 'afghanistan', 'ural'], continent: 'Europe' },

    // Africa (center-bottom)
    { id: 'north-africa', name: 'North Africa', x: 455, y: 225, neighbors: ['brazil', 'western-europe', 'southern-europe', 'egypt', 'east-africa', 'congo'], continent: 'Africa' },
    { id: 'egypt', name: 'Egypt', x: 520, y: 215, neighbors: ['north-africa', 'southern-europe', 'middle-east', 'east-africa'], continent: 'Africa' },
    { id: 'east-africa', name: 'East Africa', x: 515, y: 290, neighbors: ['egypt', 'middle-east', 'north-africa', 'congo', 'south-africa', 'madagascar'], continent: 'Africa' },
    { id: 'congo', name: 'Congo', x: 480, y: 320, neighbors: ['north-africa', 'east-africa', 'south-africa'], continent: 'Africa' },
    { id: 'south-africa', name: 'South Africa', x: 500, y: 385, neighbors: ['congo', 'east-africa', 'madagascar'], continent: 'Africa' },
    { id: 'madagascar', name: 'Madagascar', x: 555, y: 370, neighbors: ['east-africa', 'south-africa'], continent: 'Africa' },

    // Asia (right side, large)
    { id: 'middle-east', name: 'Middle East', x: 575, y: 195, neighbors: ['southern-europe', 'ukraine', 'afghanistan', 'india', 'east-africa', 'egypt'], continent: 'Asia' },
    { id: 'afghanistan', name: 'Afghanistan', x: 630, y: 140, neighbors: ['ukraine', 'ural', 'china', 'india', 'middle-east'], continent: 'Asia' },
    { id: 'ural', name: 'Ural', x: 610, y: 75, neighbors: ['ukraine', 'siberia', 'china', 'afghanistan'], continent: 'Asia' },
    { id: 'siberia', name: 'Siberia', x: 720, y: 55, neighbors: ['ural', 'yakutsk', 'irkutsk', 'mongolia', 'china'], continent: 'Asia' },
    { id: 'yakutsk', name: 'Yakutsk', x: 810, y: 55, neighbors: ['siberia', 'kamchatka', 'irkutsk'], continent: 'Asia' },
    { id: 'kamchatka', name: 'Kamchatka', x: 880, y: 85, neighbors: ['yakutsk', 'irkutsk', 'mongolia', 'japan', 'alaska'], continent: 'Asia' },
    { id: 'irkutsk', name: 'Irkutsk', x: 775, y: 105, neighbors: ['siberia', 'yakutsk', 'kamchatka', 'mongolia'], continent: 'Asia' },
    { id: 'mongolia', name: 'Mongolia', x: 760, y: 145, neighbors: ['siberia', 'irkutsk', 'kamchatka', 'japan', 'china'], continent: 'Asia' },
    { id: 'japan', name: 'Japan', x: 870, y: 150, neighbors: ['kamchatka', 'mongolia'], continent: 'Asia' },
    { id: 'china', name: 'China', x: 690, y: 195, neighbors: ['afghanistan', 'ural', 'siberia', 'mongolia', 'india', 'siam'], continent: 'Asia' },
    { id: 'india', name: 'India', x: 645, y: 260, neighbors: ['middle-east', 'afghanistan', 'china', 'siam'], continent: 'Asia' },
    { id: 'siam', name: 'Siam', x: 720, y: 280, neighbors: ['india', 'china', 'indonesia'], continent: 'Asia' },

    // Australia (far right, bottom)
    { id: 'indonesia', name: 'Indonesia', x: 775, y: 340, neighbors: ['siam', 'new-guinea', 'western-australia'], continent: 'Australia' },
    { id: 'new-guinea', name: 'New Guinea', x: 840, y: 345, neighbors: ['indonesia', 'western-australia', 'eastern-australia'], continent: 'Australia' },
    { id: 'western-australia', name: 'W. Australia', x: 830, y: 410, neighbors: ['indonesia', 'new-guinea', 'eastern-australia'], continent: 'Australia' },
    { id: 'eastern-australia', name: 'E. Australia', x: 895, y: 395, neighbors: ['new-guinea', 'western-australia'], continent: 'Australia' },
  ],
}
