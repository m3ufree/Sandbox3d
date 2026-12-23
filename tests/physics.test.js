const test = require('node:test');
const assert = require('node:assert/strict');
const Physics = require('../public/physics.js');

test('contains the four requested cars', () => {
    assert.equal(Physics.CAR_SPECS.length, 4);
    assert.deepEqual(
        Physics.CAR_SPECS.map(spec => spec.name),
        ['BMW X5', 'Lamborghini Aventador', 'ВАЗ 2110', 'БелАЗ']
    );
});

test('car accelerates and moves forward', () => {
    const state = Physics.createCarState(0, 0, 0, 0);
    for (let index = 0; index < 60; index += 1) {
        Physics.stepCar(state, { throttle: 1, steer: 0 }, 1 / 60);
    }
    assert.ok(state.speed > 0);
    assert.ok(state.z > 0);
});

test('world bounds return a collision and bounce the car', () => {
    const state = Physics.createCarState(0, 55.9, 0, Math.PI / 2);
    state.speed = 24;
    const collision = Physics.stepCar(state, { throttle: 0, steer: 0 }, 0.05);
    assert.equal(collision.type, 'bounds');
    assert.ok(state.x <= Physics.WORLD - 4);
    assert.ok(state.speed < 0);
});

test('static obstacle collision calculates impact and separates the car', () => {
    const state = Physics.createCarState(0, 0, 0, 0);
    state.speed = 10;
    const collision = Physics.resolveStaticCollision(state, {
        x: 0,
        z: 2,
        halfWidth: 2,
        halfDepth: 1
    });
    assert.ok(collision);
    assert.ok(collision.impact > 0);
    assert.ok(state.z < 0);
    assert.ok(state.speed < 0);
});

test('car collision separates both cars and calculates relative impact', () => {
    const a = Physics.createCarState(0, 0, 0, 0);
    const b = Physics.createCarState(1, 0, 2, Math.PI);
    a.speed = 10;
    const collision = Physics.resolveCarCollision(a, b);
    assert.ok(collision);
    assert.ok(collision.impact > 0);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    assert.ok(Math.sqrt(dx * dx + dz * dz) >= a.spec.radius + b.spec.radius - 0.001);
});

test('damage wrecks a car and repair restores it', () => {
    const state = Physics.createCarState(2, 0, 0, 0);
    state.speed = 8;
    const actual = Physics.applyDamage(state, 1000);
    assert.equal(actual, state.spec.durability);
    assert.equal(state.wrecked, true);
    assert.equal(state.speed, 0);
    assert.equal(state.crashes, 1);
    Physics.repairCar(state);
    assert.equal(state.damage, 0);
    assert.equal(state.crashes, 0);
    assert.equal(state.wrecked, false);
});
