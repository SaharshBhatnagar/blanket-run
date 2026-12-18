import type { Bundle, DispatchEvent, Hub, Shelter } from './types.js';

export const CITY_TEMP_C = 5;
export const CITY_LABEL = 'Delhi NCR Cold Wave';
export const DEFAULT_LEASE_MINUTES = 10;
export const EVENT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

export function createSeedHubs(): Hub[] {
  return [
    {
      id: 'hub-gn-gate',
      name: 'Greater Noida Campus Gate',
      area: 'Knowledge Park III',
      volunteerLead: 'Rohan Kulkarni',
      orbitAngle: 20,
      status: 'ACTIVE',
    },
    {
      id: 'hub-cp',
      name: 'Connaught Place Hub',
      area: 'Inner Circle Block B',
      volunteerLead: 'Meera Nair',
      orbitAngle: 110,
      status: 'ACTIVE',
    },
    {
      id: 'hub-noida-62',
      name: 'Noida Sec 62 Drop',
      area: 'Sector 62 Metro Plaza',
      volunteerLead: 'Kabir Verma',
      orbitAngle: 205,
      status: 'ACTIVE',
    },
    {
      id: 'hub-ggn-cyber',
      name: 'Gurugram Cyberhub',
      area: 'DLF Phase 2 Amphitheater',
      volunteerLead: 'Ananya Sharma',
      orbitAngle: 295,
      status: 'ACTIVE',
    },
  ];
}

export function createSeedShelters(): Shelter[] {
  return [
    {
      id: 'sh-kashmere-gate',
      name: 'Kashmere Gate Rain Basera',
      area: 'ISBT North Gate',
      nightTempC: 4,
      neededCount: 28,
      totalCapacity: 60,
      contactPerson: 'Rajesh Kumar',
      orbitAngle: 350,
    },
    {
      id: 'sh-yamuna-pushta',
      name: 'Yamuna Pushta Night Shelter',
      area: 'Geeta Colony Floodplain',
      nightTempC: 5,
      neededCount: 34,
      totalCapacity: 75,
      contactPerson: 'Sunita Devi',
      orbitAngle: 80,
    },
    {
      id: 'sh-aiims-camp',
      name: 'AIIMS Footover Relief Camp',
      area: 'Ring Road Gate 2',
      nightTempC: 6,
      neededCount: 18,
      totalCapacity: 45,
      contactPerson: 'Harpreet Singh',
      orbitAngle: 170,
    },
    {
      id: 'sh-anand-vihar',
      name: 'Anand Vihar Transit Camp',
      area: 'Terminal Exit Plaza',
      nightTempC: 7,
      neededCount: 22,
      totalCapacity: 50,
      contactPerson: 'Farhan Siddiqui',
      orbitAngle: 260,
    },
  ];
}

export function createSeedBundles(): Bundle[] {
  return [
    {
      id: 'bnd-101',
      hubId: 'hub-gn-gate',
      title: 'Heavy Wool Blankets Pack A',
      itemType: 'Blankets',
      quantity: 12,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-102',
      hubId: 'hub-gn-gate',
      title: 'Quilted Winter Jackets Set',
      itemType: 'Jackets',
      quantity: 10,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-201',
      hubId: 'hub-cp',
      title: 'Double-Fleece Blankets Pack B',
      itemType: 'Blankets',
      quantity: 15,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-202',
      hubId: 'hub-cp',
      title: 'Thermal Gloves & Caps Kit',
      itemType: 'Thermal Kits',
      quantity: 16,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-301',
      hubId: 'hub-noida-62',
      title: 'Insulated Camp Blankets Pack C',
      itemType: 'Blankets',
      quantity: 14,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-302',
      hubId: 'hub-noida-62',
      title: 'Windproof Parkas Batch',
      itemType: 'Jackets',
      quantity: 8,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-401',
      hubId: 'hub-ggn-cyber',
      title: 'Corporate Drive Blanket Crate',
      itemType: 'Blankets',
      quantity: 18,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
    {
      id: 'bnd-402',
      hubId: 'hub-ggn-cyber',
      title: 'Night Patrol Thermal Layers',
      itemType: 'Thermal Kits',
      quantity: 12,
      status: 'OPEN',
      version: 1,
      claimedBy: null,
      targetShelterId: null,
      claimedAt: null,
      leaseExpiresAt: null,
      deliveredAt: null,
      deliveredToShelterId: null,
    },
  ];
}

export function createSeedEvents(now: number = Date.now()): DispatchEvent[] {
  const ttl = Math.floor(now / 1000) + EVENT_TTL_SECONDS;
  return [
    {
      id: `evt-seed-${now}`,
      type: 'RESET',
      message:
        'Delhi NCR winter dispatch seeded with 4 hubs, 8 open bundles, and 4 active shelters.',
      actor: 'System',
      statusCode: 200,
      timestamp: now,
      ttl,
    },
  ];
}
