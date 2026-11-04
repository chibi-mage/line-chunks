import assert from 'node:assert/strict';
import test from 'node:test';
import { scoreLine } from '../javascript/mdpf-classifier.mjs';
import { inspectPrompt, tokenize } from '../javascript/mdpf-core.mjs';
import { planAutoFix } from '../javascript/mdpf-line-organization.mjs';
import { inspectStructure } from '../javascript/mdpf-structure.mjs';
import { CREATURE_CHARACTER_RANKS } from '../javascript/mdpf-rules.mjs';
import { coupleContext } from './helpers/couple-auto-fix.mjs';

test('an explicit creature count leads L3, with species and anatomy in head-to-tail order', () => {
    const source = 'tail, black scales, standing on cliff, looking down, fangs, no_humans, wings, 1Other, dragon, horns, distant towers, roaring, glowing eyes, masterpiece, thin lineart,';
    const result = planAutoFix(source);
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections.map(section => section.tags), [
        ['masterpiece'],
        ['standing on cliff'],
        ['1Other', 'no_humans', 'dragon', 'horns', 'glowing eyes', 'fangs', 'black scales', 'wings', 'tail'],
        [],
        ['looking down', 'roaring'],
        ['distant towers'],
        ['thin lineart'],
    ]);
    assert.equal(inspectPrompt(result.proposed).modules[3].text, '');
    assert.equal(planAutoFix(result.proposed).proposed, result.proposed);
    assert.equal(planAutoFix('dragon, no humans, wings,').supported, false);
    assert.equal(planAutoFix('1other, dragon, 1girl,').supported, false);
});

test('escaped creature names stay verbatim and can be sorted ahead of anatomy', () => {
    const name = String.raw`slime \(creature\)`;
    const result = planAutoFix(`glowing eyes, ${name}, 1other, green body, no humans,`);
    assert.equal(result.supported, true);
    assert.deepEqual(result.sections[2].tags, ['1other', 'no humans', name, 'glowing eyes', 'green body']);
    assert.deepEqual(planAutoFix('dragon, 1other,').sections[2].tags, ['1other', 'dragon']);
});

test('natural creature features, costume pieces, actions and scenery stay distinct', () => {
    for (const [text, module] of [
        ['animal_focus', 2], ['monster focus', 2], ['spreading wings', 2],
        ['manticore', 3], ['griffin', 3], ['tiger', 3], ['wolf', 3], ['robot', 3],
        ['bat wings', 3], ['feathered wings', 3], ['scorpion tail', 3], ['bushy tail', 3],
        ['fake wings', 4], ['horned helmet', 4], ['dragon print dress', 4],
        ['snarling', 5], ['dark woods', 6], ['glowing leaves', 6], ['chiaroscuro', 7],
    ]) assert.equal(scoreLine(text).module, module, text);
    assert.equal(scoreLine('dragon_opaque_trigger_91').status, 'unknown');
});

test('a creature and a human keep their L3 tags inside separate Forge Couple regions', () => {
    const shared = 'masterpiece, full body,';
    const source = [shared, 'wings, wolf, no humans, 1other, tail,', 'black hair, 1girl, red dress,'].join('\n---\n');
    const result = planAutoFix(source, null, coupleContext());
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.proposed.split('\n---\n').map(text => text.trim()), [
        shared, '1other, no humans, wolf, wings, tail,', '1girl, black hair,\n\nred dress,',
    ]);
});

test('the full creature vocabulary scores as L3 across case and underscore spelling', () => {
    for (const tag of Object.keys(CREATURE_CHARACTER_RANKS)) {
        for (const spelling of [tag, tag.toUpperCase().replaceAll(' ', '_')]) {
            assert.equal(scoreLine(spelling).module, 3, spelling);
        }
    }
});

const creatureProfiles = [
    ['red deer', 'branched antlers', 'deer ears', 'blue eyes', 'muzzle', 'dappled coat', 'forelegs', 'cloven hooves', 'tufted tail'],
    ['white horse', 'forelock', 'blue eyes', 'long snout', 'thick neck', 'dappled fur', 'hind legs', 'black hooves', 'horse tail'],
    ['mountain goat', 'curved horns', 'goat ears', 'amber eyes', 'rectangular pupils', 'long neck', 'split hooves'],
    ['unicorn', 'single horn', 'blue eyes', 'spine spikes', 'feathered wings', 'sharp claws', 'braided tail'],
    ['wyvern', 'black horns', 'blue eyes', 'serrated teeth', 'black scales', 'dorsal spines', 'bat wings', 'curved claws', 'spiked tail'],
    ['rhinoceros beetle', 'single horn', 'compound eyes', 'mandibles', 'black carapace', 'jointed legs', 'elytra', 'pincers'],
    ['luna moth', 'feathery antennae', 'compound eyes', 'proboscis', 'segmented abdomen', 'translucent wings'],
    ['clownfish', 'blue eyes', 'gill slits', 'striped scales', 'dorsal fin', 'caudal fin'],
    ['blue koi', 'blue eyes', 'barbels', 'external gills', 'iridescent scales', 'pectoral fins', 'forked tail'],
    ['giant spider', 'eight eyes', 'mandibles', 'exoskeleton', 'eight legs', 'curved claws'],
    [String.raw`cricket \(insect\)`, 'antennae', 'compound eyes', 'mandibles', 'thorax', 'hind legs', 'wing covers'],
    ['snow leopard', 'cat ears', 'blue eyes', 'whiskers', 'striped fur', 'retractable claws', 'paw pads', 'bushy tail'],
];
for (const profile of creatureProfiles) test(`head-to-tail Auto Fix for ${profile[0]}`, () => {
    const expected = ['1other', 'no humans', ...profile];
    for (const spell of [tag => tag, tag => tag.toUpperCase().replaceAll(' ', '_')]) {
        const ordered = expected.map(spell);
        const scrambled = ordered.filter((_, index) => index % 2).concat(ordered.filter((_, index) => index % 2 === 0).reverse());
        const source = [...scrambled, 'masterpiece', 'full body', 'forest', 'thin lineart'].join(',\n') + ',';
        const result = planAutoFix(source);
        assert.equal(result.supported, true, result.issues.join('\n'));
        assert.deepEqual(result.sections[2].tags, ordered);
        const tags = text => tokenize(text).tokens.map(token => token.text.trim()).filter(Boolean).sort();
        assert.deepEqual(tags(result.proposed), tags(source));
        assert.equal(planAutoFix(result.proposed).proposed, result.proposed);
    }
});

test('creature actions, equipment and scenery stay out of L3', () => {
    const source = 'koi pond, fake antlers, white unicorn, 1other, galloping, single horn, saddle blanket, baring fangs, curled tail, fake antennae, curling tail,';
    const result = planAutoFix(source);
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections.map(section => section.tags), [
        [], ['galloping', 'curling tail'], ['1other', 'white unicorn', 'single horn', 'curled tail'],
        ['fake antlers', 'fake antennae', 'saddle blanket'], ['baring fangs'], ['koi pond'], [],
    ]);
    assert.equal(scoreLine('blue koi print shirt').module, 4);
    assert.equal(scoreLine('artifact_trigger blue koi').status, 'unknown');
    assert.equal(scoreLine('ram').module, null);
});

test('furry and animal prompts share color rules and retain their original count tags', () => {
    const appearance = ['green fox', 'black ear tips', 'amber eyes', 'white muzzle', 'blue fur', 'cream chest fur', 'white tail tip'];
    for (const prefix of [['1boy', 'solo'], ['1girl', 'solo'], ['1other', 'no humans']]) {
        for (const spell of [tag => tag, tag => tag.toUpperCase().replaceAll(' ', '_')]) {
            const source = [...appearance.slice().reverse(), ...prefix.slice().reverse(), 'wagging tail', 'blue fur coat', 'looking at viewer', 'forest']
                .map(spell).join(',\n') + ',';
            const result = planAutoFix(source);
            assert.equal(result.supported, true, result.issues.join('\n'));
            assert.deepEqual(result.sections.map(section => section.tags), [
                [], ['wagging tail'], [...prefix, ...appearance], ['blue fur coat'], ['looking at viewer'], ['forest'], [],
            ].map(tags => tags.map(spell)));
            assert.equal(planAutoFix(result.proposed).proposed, result.proposed);
        }
    }
});

test('anthro identities, mixed fur colors and local markings stay distinct from clothing', () => {
    const result = planAutoFix('white tail tip, brown belly fur, blue-and-white fur, green eyes, anthro wolf, 1girl, blue fur scarf, fake fox ears,');
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections[2].tags, ['1girl', 'anthro wolf', 'green eyes', 'blue-and-white fur', 'brown belly fur', 'white tail tip']);
    for (const tag of ['furry fox', 'blue and white fur', 'multicolored fur', 'white inner ear fur', 'orange cheek fur']) {
        assert.equal(scoreLine(tag).module, 3, tag);
    }
    for (const tag of ['blue fur scarf', 'fake fox ears', 'green fox print shirt', 'blue and white fur coat']) {
        assert.equal(scoreLine(tag).module, 4, tag);
    }
    assert.equal(scoreLine('green fox custom trigger').status, 'unknown');
    assert.equal(planAutoFix('green fox, blue fur, anthro fox,').supported, false);
});

test('detect labels scored quality and style around an authored pair without changing ownership', () => {
    const source = [
        'beginner artist, amateur,', 'size difference,', '1girl, black hair,', 'red dress,',
        'man next to girl,', '1boy, black hair,', 'male swim briefs,', 'rooftop,',
        'messy lineart, colored lineart, thin lineart',
    ].join('\n\n');
    const detected = inspectStructure(source);
    assert.equal(detected.supported, true);
    assert.deepEqual(detected.blocks.map(row => row.module ?? row.kind), [1, 2, 3, 4, 'placement', 3, 4, 6, 7]);
    assert.equal(detected.source, source);
    assert.equal(planAutoFix(source).supported, false);
});

test('animal girl and boy identities stay in L3 during Auto Fix', () => {
    const result = planAutoFix('blue fur, rabbit_girl, 1girl, green eyes, rabbit girl print shirt,');
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections[2].tags, ['1girl', 'rabbit_girl', 'green eyes', 'blue fur']);
    assert.deepEqual(result.sections[3].tags, ['rabbit girl print shirt']);
    assert.deepEqual(result.sections[6].tags, []);
    for (const tag of ['rabbit girl', 'Rabbit Boy', 'wolf girl', 'deer boy', 'goat girl']) assert.equal(scoreLine(tag).module, 3, tag);
    assert.equal(scoreLine('mystery girl').status, 'unknown');
});

test('named positive embeddings follow all Pony scores and precede other quality tags', () => {
    const source = 'masterpiece, 1boy, rabbit boy, score_7_up, MechaP0s, MechaP0s2, ILXLpos, best quality, IllusP0s, score_9, lazypos, score_1_up,';
    const result = planAutoFix(source);
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections[0].tags, ['score_9', 'score_7_up', 'score_1_up', 'MechaP0s', 'MechaP0s2', 'ILXLpos', 'IllusP0s', 'lazypos', 'masterpiece', 'best quality']);
    assert.deepEqual(result.sections[2].tags, ['1boy', 'rabbit boy']);
    assert.equal(planAutoFix(result.proposed).proposed, result.proposed);
    assert.deepEqual(planAutoFix('masterpiece, 1boy, lazypos,').sections[0].tags, ['lazypos', 'masterpiece']);
    assert.equal(scoreLine('lazypos_variant').status, 'unknown');
});

test('dragon recipe separates color direction, framing, anatomy and scenery', () => {
    const source = [
        'vivid colors, visual storytelling,', 'dragon focus, floating,',
        '1other, no humans, glowing eyes, mythical dragon, wings,',
        'open mouth,', 'distant gothic architecture, ethereal bloom,', 'oil painting,',
    ].join('\n\n');
    const result = planAutoFix(source);
    assert.equal(result.supported, true, result.issues.join('\n'));
    assert.deepEqual(result.sections.map(section => section.tags), [
        ['vivid colors', 'visual storytelling'], ['dragon focus', 'floating'],
        ['1other', 'no humans', 'mythical dragon', 'glowing eyes', 'wings'],
        [], ['open mouth'], ['distant gothic architecture', 'ethereal bloom'], ['oil painting'],
    ]);
    assert.equal(inspectPrompt(result.proposed).modules[3].text, '');
    const missingComma = planAutoFix(source.replace('open mouth,', 'open mouth'));
    assert.equal(missingComma.supported, false);
    assert.equal(missingComma.proposed, null);
    assert.match(missingComma.review[0].reason, /Cross-line item/);
    for (const [tag, module] of [
        ['muted colors', 1], ['wyvern focus', 2], ['hovering', 2], ['two-headed dragon', 3],
        ['cathedral spires', 6], ['ethereal glow', 6], ['floating islands', 6],
    ]) assert.equal(scoreLine(tag).module, module, tag);
    assert.equal(scoreLine('gothic architecture print shirt').module, 4);
});
