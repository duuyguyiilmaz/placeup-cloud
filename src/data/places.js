// Sample data retained from prototype.html. The API will replace this module later.
export const activities = [
  { name: 'Studying', icon: 'book', description: 'A little more focus' },
  { name: 'Working', icon: 'work', description: 'Your office, anywhere' },
  { name: 'Socializing', icon: 'social', description: 'Good company, good coffee' },
  { name: 'Meetings', icon: 'meeting', description: 'Room for your next idea' },
];

const imageDescriptions = [
  'Sunlit cafe with a green sofa and laptop seating',
  'Warm cafe with coffee tables and woven chairs',
  'Quiet meeting room with a shared wooden table',
];

export const places = [
  { id: 1, name: 'The Green Room', area: 'Moda, Kadikoy', photo: 0, activity: 'Studying', rating: '4.8', reviews: 124, price: '150–300 TL', tags: ['Wi-Fi', 'Power outlets', 'Quiet'], capacity: 8, description: 'A sunlit neighborhood corner for your next chapter, a good coffee, and a little uninterrupted focus.' },
  { id: 2, name: 'Sunday Social', area: 'Cihangir, Beyoglu', photo: 1, activity: 'Socializing', rating: '4.7', reviews: 86, price: '200–400 TL', tags: ['Cozy atmosphere', 'Outdoor seats'], capacity: 6, description: 'Warm coffee, easy conversation, and a table worth lingering at. Bring a friend and take the afternoon slowly.' },
  { id: 3, name: 'Common Ground', area: 'Karakoy, Beyoglu', photo: 2, activity: 'Meetings', rating: '4.9', reviews: 59, price: '350 TL / hour', tags: ['Meeting room', 'Up to 8 people'], capacity: 8, description: 'A calm, considered meeting space with a shared table and room to think together. Made for your next good idea.' },
  { id: 4, name: 'Chapter & Coffee', area: 'Besiktas', photo: 0, activity: 'Studying', rating: '4.6', reviews: 73, price: '150–300 TL', tags: ['Wi-Fi', 'Power outlets', 'Quiet'], capacity: 4, description: 'Settle in with your notes and your favorite coffee. A quiet spot for studying, reading, and making a little progress.' },
  { id: 5, name: 'Olive Workspace', area: 'Yeldegirmeni, Kadikoy', photo: 2, activity: 'Working', rating: '4.8', reviews: 92, price: '200–400 TL', tags: ['Fast Wi-Fi', 'Power outlets'], capacity: 6, description: 'Your office for the afternoon. A comfortable shared space for focused work, fresh perspectives, and a change of scene.' },
  { id: 6, name: 'Little Courtyard', area: 'Balat, Fatih', photo: 1, activity: 'Socializing', rating: '4.7', reviews: 108, price: '150–300 TL', tags: ['Garden', 'Pet friendly'], capacity: 6, description: 'A welcoming neighborhood hideaway for good company and slow afternoons. A small pause in the middle of the city.' },
].map(place => ({ ...place, bookable: [1, 3].includes(place.id), image: `/images/place-${place.photo}.jpg`, imageDescription: imageDescriptions[place.photo] }));
