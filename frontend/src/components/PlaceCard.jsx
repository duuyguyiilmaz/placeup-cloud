import Icon from './Icon.jsx';

export default function PlaceCard({ place, saved, onSave, onOpen }) {
  return (
    <article className="place-card">
      <div className="card-photo">
        <button className="photo-link" onClick={() => onOpen(place)} aria-label={`View ${place.name}`}>
          <img src={place.image} alt={place.imageDescription} loading="lazy" width="512" height="320" />
        </button>
        <span className="badge">{place.activity === 'Meetings' ? 'Meeting space' : place.activity}</span>
        <button className={`heart-button ${saved ? 'is-saved' : ''}`} onClick={() => onSave(place.id)} aria-label={`${saved ? 'Remove' : 'Save'} ${place.name}${saved ? ' from favorites' : ' to favorites'}`} aria-pressed={saved}>
          <Icon name="heart" />
        </button>
      </div>
      <div className="card-body">
        <div className="card-heading">
          <h3><button onClick={() => onOpen(place)}>{place.name}</button></h3>
          <span className="rating"><span aria-hidden="true">★</span> {place.rating}<span className="sr-only"> out of 5</span></span>
        </div>
        <p className="location"><Icon name="pin" />{place.area}</p>
        <div className="chips">{place.tags.map(tag => <span key={tag}>{tag}</span>)}</div>
        <div className="card-footer"><span>{place.price}</span><button className="text-button" onClick={() => onOpen(place)}>View place</button></div>
      </div>
    </article>
  );
}
