import { Injectable, inject, signal } from '@angular/core';
import { PriceDataService } from '../../price-check/trade/price-data.service';

const names = (file: string): Promise<Record<string, string>> =>
  fetch('data/' + file)
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { names?: Record<string, string> } | null) => j?.names ?? {})
    .catch(() => ({}));

// A base whose art stands for the whole item class, for an item the source names only by class (Maxroll rares).
const CLASS_ART: Record<string, string> = {
  'weapon.onemace': 'marauding mace',
  'weapon.twomace': 'aberrant sledge',
  'weapon.onesword': 'broadsword',
  'weapon.twosword': 'broad greatsword',
  'weapon.spear': 'ironhead spear',
  'weapon.sceptre': 'shrine sceptre',
  'weapon.wand': 'acrid wand',
  'weapon.flail': 'abyssal flail',
  'weapon.bow': 'composite bow',
  'weapon.crossbow': 'alloy crossbow',
  'weapon.staff': 'ashen staff',
  'weapon.warstaff': 'aegis quarterstaff',
  'weapon.dagger': 'obsidian dagger',
  'weapon.claw': 'crude claw',
  'weapon.talisman': 'ashbark talisman',
  'armour.helmet': 'closed helm',
  'armour.chest': 'champion cuirass',
  'armour.gloves': 'embroidered gloves',
  'armour.boots': 'cavalry boots',
  'armour.shield': 'defiant tower shield',
  'armour.buckler': 'ancient buckler',
  'armour.focus': 'crystal focus',
  'armour.quiver': 'broadhead quiver',
  'accessory.belt': 'heavy belt',
  'accessory.ring': 'iron ring',
  'accessory.amulet': 'amber amulet',
};

// Item art for the equipment, from files inside the app (gem colour and art: FollowGemData).
@Injectable({ providedIn: 'root' })
export class FollowArtService {
  private readonly bases = signal<Record<string, string>>({});
  private readonly priceData = inject(PriceDataService);
  private started = false;

  load(): void {
    if (this.started) return;
    this.started = true;
    // Craft bases (base-icons.json) plus helmets, boots and weapons (equipment-icons.json).
    void Promise.all([names('equipment-icons.json'), names('base-icons.json')]).then(([eq, craft]) => this.bases.set({ ...eq, ...craft }));
    // The trade site's item list knows the base of uniques newer than the app's list.
    void this.priceData.load();
  }

  // The item's own art, else its base's, else a base of its class; '' leaves the slot's drawn icon.
  itemIcon(name: string, base: string, category = ''): string {
    const b = this.bases();
    const own = b[name.toLowerCase()] ?? b[base.toLowerCase()];
    if (own) return own;
    const uniqueBase = name && this.priceData.loaded() ? this.priceData.uniqueBase(name) : '';
    return (uniqueBase && b[uniqueBase.toLowerCase()]) || b[CLASS_ART[category] ?? ''] || '';
  }
}
