import Icon from './Icon.jsx';

export default function PlaceCard({ place, onReserve }) {
  return <article className="place-card">
    <img className="place-image" src={place.image} alt={place.imageDescription} width="600" height="340" />
    <div className="card-body"><h2>{place.name}</h2><p className="location"><Icon name="pin" />{place.area}</p>
      <p className="place-description">{place.description}</p>
      <div className="card-footer"><span>Up to {place.capacity} people · 1 hour</span><button className="button" onClick={() => onReserve(place)}>Reserve</button></div>
    </div>
  </article>;
}
