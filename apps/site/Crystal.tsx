// The hexagonal girdle has unit edges and apothem √3/2.
// Each triangular facet tilts inward by asin((√3/2)/1.75).
export function Crystal() {
  return (
    <div className="gemSpace" aria-hidden="true">
      <div className="gem">
        {[1, 0.74, 1.34, 0.83, 1.13, 0.91].map((light, i) => {
          const facet = { filter: "brightness(" + light + ")" };
          return (
            <div
              key={i}
              style={{
                transform: "rotateY(" + i * 60 + "deg) translateZ(0.866em)",
              }}
            >
              <i style={facet} />
              <i style={facet} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
