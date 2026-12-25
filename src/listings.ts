/** All listings are made up. `null` means the listing does not say. */
export interface Listing {
  id: string;
  title: string;
  pricePerNight: number;
  availableFrom: string;
  availableTo: string;
  bathtub: boolean | null;
  description: string;
}

export interface Trip {
  city: string;
  from: string;
  to: string;
  maxPricePerNight: number;
}

export const TRIP: Trip = { city: 'Lisbon', from: '2027-01-10', to: '2027-02-10', maxPricePerNight: 90 };

const winter = { availableFrom: '2027-01-01', availableTo: '2027-03-01' };

export const LISTINGS: readonly Listing[] = [
  { id: 'alfama-loft', title: 'Loft in Alfama', pricePerNight: 78, ...winter, bathtub: true, description: 'Bright loft above a bar street, lively at night.' },
  { id: 'graca-view', title: 'Flat with a view in Graça', pricePerNight: 84, ...winter, bathtub: null, description: 'Sunny top floor, quiet lane, desk by the window.' },
  { id: 'baixa-studio', title: 'Studio in Baixa', pricePerNight: 62, ...winter, bathtub: false, description: 'Compact studio on a busy tram street.' },
  { id: 'chiado-palace', title: 'Palace apartment in Chiado', pricePerNight: 210, ...winter, bathtub: true, description: 'High ceilings, quiet courtyard.' },
  { id: 'belem-garden', title: 'Garden flat in Belém', pricePerNight: 70, availableFrom: '2027-01-20', availableTo: '2027-03-01', bathtub: true, description: 'Quiet garden, bright kitchen.' },
  { id: 'estrela-home', title: 'Family home in Estrela', pricePerNight: 88, ...winter, bathtub: true, description: 'Quiet street by the park, bright living room, desk.' },
  { id: 'anjos-basement', title: 'Basement in Anjos', pricePerNight: 48, ...winter, bathtub: null, description: 'Quiet but dark, small window to the yard.' },
  { id: 'campo-ourique', title: 'Two rooms in Campo de Ourique', pricePerNight: 81, ...winter, bathtub: true, description: 'Sunny flat near the market, quiet building, desk.' },
  { id: 'bairro-alto', title: 'Attic in Bairro Alto', pricePerNight: 66, ...winter, bathtub: true, description: 'Bright attic, bars downstairs until late.' },
];
