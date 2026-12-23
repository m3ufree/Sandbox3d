(function (root, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory();
    } else {
        root.GeambPhysics = factory();
    }
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var WORLD = 60;

    var CAR_SPECS = [
        {
            id: 'bmw-x5',
            name: 'BMW X5',
            color: 0x2f6fed,
            maxSpeed: 24,
            acceleration: 12,
            durability: 120,
            damageFactor: 0.8,
            mass: 2.2,
            width: 2.3,
            height: 1,
            length: 4.5,
            radius: 1.45,
            turnRate: 1.8
        },
        {
            id: 'lamborghini-aventador',
            name: 'Lamborghini Aventador',
            color: 0xf29c1b,
            maxSpeed: 34,
            acceleration: 18,
            durability: 70,
            damageFactor: 1.35,
            mass: 1.4,
            width: 2.1,
            height: 0.55,
            length: 4.3,
            radius: 1.4,
            turnRate: 2.1
        },
        {
            id: 'vaz-2110',
            name: 'ВАЗ 2110',
            color: 0xb92f38,
            maxSpeed: 17,
            acceleration: 9,
            durability: 50,
            damageFactor: 1.6,
            mass: 1,
            width: 1.8,
            height: 0.75,
            length: 4,
            radius: 1.3,
            turnRate: 1.7
        },
        {
            id: 'belaz',
            name: 'БелАЗ',
            color: 0xe0aa18,
            maxSpeed: 12,
            acceleration: 6,
            durability: 250,
            damageFactor: 0.35,
            mass: 8,
            width: 4.2,
            height: 2.4,
            length: 6.5,
            radius: 2.4,
            turnRate: 1.1
        }
    ];

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function forward(state) {
        return {
            x: Math.sin(state.heading),
            z: Math.cos(state.heading)
        };
    }

    function createCarState(specIndex, x, z, heading) {
        return {
            specIndex: specIndex,
            spec: CAR_SPECS[specIndex],
            x: x,
            z: z,
            heading: heading || 0,
            speed: 0,
            damage: 0,
            crashes: 0,
            wrecked: false
        };
    }

    function stepCar(state, input, dt) {
        var spec = state.spec;
        var throttle = clamp(input.throttle || 0, -1, 1);
        var steer = clamp(input.steer || 0, -1, 1);
        var direction = forward(state);
        var collision = null;
        var limit = WORLD - 4;

        dt = Math.min(dt, 0.05);
        if (state.wrecked) {
            throttle = 0;
        }

        if (throttle > 0) {
            state.speed += spec.acceleration * throttle * dt;
        } else if (throttle < 0) {
            if (state.speed > 0.5) {
                state.speed += spec.acceleration * 1.4 * throttle * dt;
            } else {
                state.speed += spec.acceleration * 0.6 * throttle * dt;
            }
        } else {
            state.speed *= Math.exp(-1.8 * dt);
            if (Math.abs(state.speed) < 0.05) {
                state.speed = 0;
            }
        }

        state.speed = clamp(state.speed, -spec.maxSpeed * 0.35, spec.maxSpeed);
        state.heading += steer * spec.turnRate * dt * Math.min(1, Math.abs(state.speed) / 4) *
            (state.speed >= 0 ? 1 : -1);
        direction = forward(state);
        state.x += direction.x * state.speed * dt;
        state.z += direction.z * state.speed * dt;

        if (state.x < -limit) {
            collision = { type: 'bounds', nx: 1, nz: 0, impact: Math.abs(state.speed), x: -limit, z: state.z };
            state.x = -limit;
        } else if (state.x > limit) {
            collision = { type: 'bounds', nx: -1, nz: 0, impact: Math.abs(state.speed), x: limit, z: state.z };
            state.x = limit;
        }
        if (state.z < -limit) {
            collision = { type: 'bounds', nx: 0, nz: 1, impact: Math.abs(state.speed), x: state.x, z: -limit };
            state.z = -limit;
        } else if (state.z > limit) {
            collision = { type: 'bounds', nx: 0, nz: -1, impact: Math.abs(state.speed), x: state.x, z: limit };
            state.z = limit;
        }

        if (collision) {
            state.speed *= -0.25;
        }
        return collision;
    }

    function resolveStaticCollision(state, obstacle) {
        var closestX = clamp(state.x, obstacle.x - obstacle.halfWidth, obstacle.x + obstacle.halfWidth);
        var closestZ = clamp(state.z, obstacle.z - obstacle.halfDepth, obstacle.z + obstacle.halfDepth);
        var dx = state.x - closestX;
        var dz = state.z - closestZ;
        var distanceSq = dx * dx + dz * dz;
        var radius = state.spec.radius;
        var distance;
        var nx;
        var nz;
        var penetration;
        var direction;
        var velocityX;
        var velocityZ;
        var impact;

        if (distanceSq >= radius * radius) {
            return null;
        }

        if (distanceSq > 0.0001) {
            distance = Math.sqrt(distanceSq);
            nx = dx / distance;
            nz = dz / distance;
            penetration = radius - distance;
        } else {
            var left = state.x - (obstacle.x - obstacle.halfWidth);
            var right = (obstacle.x + obstacle.halfWidth) - state.x;
            var back = state.z - (obstacle.z - obstacle.halfDepth);
            var front = (obstacle.z + obstacle.halfDepth) - state.z;
            var nearest = Math.min(left, right, back, front);
            nx = 0;
            nz = 0;
            if (nearest === left) {
                nx = -1;
            } else if (nearest === right) {
                nx = 1;
            } else if (nearest === back) {
                nz = -1;
            } else {
                nz = 1;
            }
            penetration = nearest + radius;
            closestX = state.x;
            closestZ = state.z;
        }

        state.x += nx * penetration;
        state.z += nz * penetration;
        direction = forward(state);
        velocityX = direction.x * state.speed;
        velocityZ = direction.z * state.speed;
        impact = Math.max(0, -(velocityX * nx + velocityZ * nz));
        if (impact > 1) {
            state.speed *= -0.25;
        }

        return {
            type: 'static',
            nx: nx,
            nz: nz,
            impact: impact,
            x: closestX,
            z: closestZ
        };
    }

    function resolveCarCollision(a, b) {
        var dx = b.x - a.x;
        var dz = b.z - a.z;
        var distanceSq = dx * dx + dz * dz;
        var minDistance = a.spec.radius + b.spec.radius;
        var distance;
        var nx;
        var nz;
        var penetration;
        var totalMass = a.spec.mass + b.spec.mass;
        var directionA;
        var directionB;
        var relativeVelocity;
        var impact;

        if (distanceSq >= minDistance * minDistance) {
            return null;
        }

        distance = Math.sqrt(distanceSq);
        if (distance < 0.0001) {
            nx = 1;
            nz = 0;
            distance = 0;
        } else {
            nx = dx / distance;
            nz = dz / distance;
        }
        penetration = minDistance - distance;
        a.x -= nx * penetration * (b.spec.mass / totalMass);
        a.z -= nz * penetration * (b.spec.mass / totalMass);
        b.x += nx * penetration * (a.spec.mass / totalMass);
        b.z += nz * penetration * (a.spec.mass / totalMass);

        directionA = forward(a);
        directionB = forward(b);
        relativeVelocity = (directionB.x * b.speed - directionA.x * a.speed) * nx +
            (directionB.z * b.speed - directionA.z * a.speed) * nz;
        impact = Math.max(0, -relativeVelocity);
        if (impact > 1) {
            a.speed *= -0.2;
            b.speed *= -0.2;
        }

        return {
            type: 'car',
            nx: nx,
            nz: nz,
            impact: impact,
            x: (a.x + b.x) / 2,
            z: (a.z + b.z) / 2
        };
    }

    function applyDamage(state, amount) {
        var actual;
        if (amount <= 0 || state.wrecked) {
            return 0;
        }
        actual = Math.min(amount, state.spec.durability - state.damage);
        state.damage += actual;
        state.crashes += 1;
        if (state.damage >= state.spec.durability) {
            state.wrecked = true;
            state.speed = 0;
        }
        return actual;
    }

    function repairCar(state) {
        state.damage = 0;
        state.crashes = 0;
        state.speed = 0;
        state.wrecked = false;
    }

    return {
        WORLD: WORLD,
        CAR_SPECS: CAR_SPECS,
        clamp: clamp,
        forward: forward,
        createCarState: createCarState,
        stepCar: stepCar,
        resolveStaticCollision: resolveStaticCollision,
        resolveCarCollision: resolveCarCollision,
        applyDamage: applyDamage,
        repairCar: repairCar
    };
}));
