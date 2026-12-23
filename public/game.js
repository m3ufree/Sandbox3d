(function () {
    'use strict';

    var Physics = window.GeambPhysics;
    var canvas = document.getElementById('game-canvas');
    var errorBox = document.getElementById('error');
    var errorText = document.getElementById('error-text');
    var dom = {
        carInfo: document.getElementById('car-info'),
        speed: document.getElementById('speed'),
        damageText: document.getElementById('damage-text'),
        damageFill: document.getElementById('damage-fill'),
        crashCount: document.getElementById('crash-count'),
        gamepadStatus: document.getElementById('gamepad-status')
    };
    var scene;
    var camera;
    var renderer;
    var obstacles = [];
    var carVisuals = [];
    var particles = [];
    var activeIndex = 0;
    var cameraOrbit = 0;
    var keys = {};
    var touch = { gas: false, brake: false, left: false, right: false };
    var padState = { connected: false, throttle: 0, steer: 0, camera: 0, a: false, b: false };
    var previousPad = { x: false, y: false, left: false, right: false };
    var lastGamepadStatus = '';
    var sparkGeometry;
    var smokeGeometry;
    var sparkMaterial;
    var smokeMaterial;
    var lastFrame = 0;
    var lastHud = 0;
    var requestFrame = window.requestAnimationFrame || function (callback) {
        return window.setTimeout(function () { callback(new Date().getTime()); }, 16);
    };

    function showError(message) {
        errorText.textContent = message;
        errorBox.hidden = false;
    }

    function shadeColor(hex, factor) {
        var source = new THREE.Color(hex);
        return new THREE.Color(source.r * factor, source.g * factor, source.b * factor);
    }

    function makeBox(width, height, depth, hex, x, y, z, shaded) {
        var geometry = new THREE.BoxGeometry(width, height, depth);
        var material;
        var factors = [0.72, 0.9, 1.08, 0.82, 1, 0.62];
        var materials = [];
        var index;
        if (shaded) {
            for (index = 0; index < factors.length; index += 1) {
                materials.push(new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: shadeColor(hex, factors[index]) }));
            }
            material = materials;
        } else {
            material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: hex });
        }
        var mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x || 0, y || 0, z || 0);
        return mesh;
    }

    function makeCylinder(radius, height, hex, segments) {
        return new THREE.Mesh(
            new THREE.CylinderGeometry(radius, radius, height, segments || 10),
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: hex })
        );
    }

    function makeSphere(radius, hex, widthSegments, heightSegments) {
        return new THREE.Mesh(
            new THREE.SphereGeometry(radius, widthSegments || 8, heightSegments || 6),
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: hex })
        );
    }

    function addObstacle(mesh, x, z, halfWidth, halfDepth) {
        scene.add(mesh);
        obstacles.push({ x: x, z: z, halfWidth: halfWidth, halfDepth: halfDepth });
    }

    function addBuilding(x, z, width, depth, height, hex) {
        addObstacle(makeBox(width, height, depth, hex, x, height / 2, z, false), x, z, width / 2, depth / 2);
    }

    function addTree(x, z) {
        var trunk = makeCylinder(0.35, 2.4, 0x694b2c, 7);
        trunk.position.set(x, 1.2, z);
        var leaves = makeSphere(1.8, 0x3d8b45, 7, 5);
        leaves.position.set(x, 3.2, z);
        scene.add(trunk);
        scene.add(leaves);
        obstacles.push({ x: x, z: z, halfWidth: 0.55, halfDepth: 0.55 });
    }

    function addBarrier(x, z, width, depth) {
        addObstacle(makeBox(width, 1, depth, 0xd97925, x, 0.5, z, false), x, z, width / 2, depth / 2);
    }

    function buildWorld() {
        var ground = new THREE.Mesh(
            new THREE.PlaneGeometry(240, 240, 16, 16),
            new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0x78a96b })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.y = -0.06;
        scene.add(ground);

        scene.add(makeBox(16, 0.06, 240, 0x4b5563, 0, 0, 0, false));
        scene.add(makeBox(240, 0.06, 16, 0x4b5563, 0, 0.01, 0, false));

        var index;
        for (index = -5; index <= 5; index += 1) {
            if (index !== 0) {
                scene.add(makeBox(0.25, 0.07, 3, 0xf2d16b, index * 3, 0.05, 0, false));
                scene.add(makeBox(3, 0.07, 0.25, 0xf2d16b, 0, 0.06, index * 3, false));
            }
        }

        var buildings = [
            [-28, -28, 10, 8, 8, 0x8d99ae],
            [0, -32, 12, 7, 10, 0x9aa7b2],
            [28, -28, 9, 9, 7, 0x7f8c9b],
            [-32, 0, 8, 12, 9, 0xa0785a],
            [32, 0, 8, 12, 8, 0x8d99ae],
            [-28, 28, 10, 8, 7, 0x9aa7b2],
            [0, 32, 12, 7, 9, 0x8d99ae],
            [28, 28, 9, 9, 10, 0xa0785a]
        ];
        for (index = 0; index < buildings.length; index += 1) {
            var building = buildings[index];
            addBuilding(building[0], building[1], building[2], building[3], building[4], building[5]);
        }

        var trees = [
            [-15, -25], [15, -25], [-25, -15], [25, -15],
            [-25, 15], [25, 15], [-15, 25], [15, 25],
            [-38, -12], [38, 12]
        ];
        for (index = 0; index < trees.length; index += 1) {
            addTree(trees[index][0], trees[index][1]);
        }

        addBarrier(-8, -17, 4, 1);
        addBarrier(8, 17, 4, 1);
        addBarrier(-17, 8, 1, 4);
        addBarrier(17, -8, 1, 4);
    }

    function syncCarVisual(car, dt) {
        var state = car.state;
        car.group.position.set(state.x, 0, state.z);
        car.group.rotation.y = state.heading;
        var index;
        for (index = 0; index < car.wheels.length; index += 1) {
            car.wheels[index].mesh.rotation.x += state.speed * dt / car.wheelRadius;
        }
    }

    function updateCarDamageVisual(car) {
        var ratio = Math.min(1, car.state.damage / car.state.spec.durability);
        var factor = 1 - ratio * 0.65;
        var index;
        for (index = 0; index < car.bodyMaterials.length; index += 1) {
            var material = car.bodyMaterials[index];
            var base = car.baseColors[index];
            material.color.r = base.r * factor;
            material.color.g = base.g * factor;
            material.color.b = base.b * factor;
        }
    }

    function restoreCarGeometry(car) {
        var index;
        for (index = 0; index < car.body.geometry.vertices.length; index += 1) {
            car.body.geometry.vertices[index].copy(car.baseVertices[index]);
        }
        car.body.geometry.verticesNeedUpdate = true;
        updateCarDamageVisual(car);
    }

    function deformCar(car, point, amount) {
        syncCarVisual(car, 0);
        car.group.updateMatrixWorld(true);
        var localPoint = car.group.worldToLocal(new THREE.Vector3(point.x, 1, point.z));
        var direction = localPoint.clone();
        direction.y = 0;
        if (direction.lengthSq() < 0.001) {
            direction.set(0, 0, 1);
        }
        direction.normalize();
        var strength = Math.min(0.5, 0.08 + amount * 0.025);
        var vertices = car.body.geometry.vertices;
        var index;
        for (index = 0; index < vertices.length; index += 1) {
            var vertex = vertices[index];
            var distance = vertex.distanceTo(localPoint);
            if (distance < 3.5) {
                var falloff = 1 - distance / 3.5;
                vertex.addScaledVector(direction, -strength * falloff);
                vertex.x += (Math.random() - 0.5) * strength * 0.35 * falloff;
                vertex.y += (Math.random() - 0.5) * strength * 0.2 * falloff;
            }
        }
        car.body.geometry.verticesNeedUpdate = true;
    }

    function createCarVisual(state) {
        var spec = state.spec;
        var group = new THREE.Group();
        var body = makeBox(spec.width, spec.height, spec.length, spec.color, 0, 0.35 + spec.height / 2, 0, true);
        group.add(body);

        var cabinHeight = spec.id === 'belaz' ? 1.2 : Math.max(0.45, spec.height * 0.75);
        var cabinWidth = spec.width * 0.82;
        var cabinLength = spec.id === 'belaz' ? 1.8 : spec.length * 0.45;
        var cabinY = 0.35 + spec.height + cabinHeight / 2 - 0.08;
        var cabinZ = -spec.length * 0.08;
        if (spec.id === 'belaz') {
            cabinY = 2.9;
            cabinZ = spec.length * 0.28;
        }
        var cabin = makeBox(cabinWidth, cabinHeight, cabinLength, 0x263b53, 0, cabinY, cabinZ, false);
        group.add(cabin);

        if (spec.id === 'bmw-x5') {
            group.add(makeBox(0.12, 0.12, 2, 0x202830, -0.72, 2.25, -0.2, false));
            group.add(makeBox(0.12, 0.12, 2, 0x202830, 0.72, 2.25, -0.2, false));
        } else if (spec.id === 'lamborghini-aventador') {
            group.add(makeBox(1.8, 0.12, 0.5, spec.color, 0, 1.1, -1.8, false));
        } else if (spec.id === 'belaz') {
            group.add(makeBox(spec.width * 0.85, 1.4, spec.length * 0.55, 0x9c7612, 0, 2.6, -spec.length * 0.18, false));
        }

        var wheelRadius = spec.id === 'belaz' ? 0.8 : 0.38;
        var wheelWidth = spec.id === 'belaz' ? 0.5 : 0.25;
        var wheelGeometry = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 10);
        wheelGeometry.rotateZ(Math.PI / 2);
        var wheelMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0x171b20 });
        var wheelZs = [-spec.length * 0.32, spec.length * 0.32];
        if (spec.id === 'belaz') {
            wheelZs.push(0);
        }
        var wheels = [];
        var xSide;
        var zIndex;
        for (xSide = -1; xSide <= 1; xSide += 2) {
            for (zIndex = 0; zIndex < wheelZs.length; zIndex += 1) {
                var wheel = new THREE.Mesh(wheelGeometry, wheelMaterial);
                wheel.position.set(xSide * (spec.width / 2 + 0.08), wheelRadius, wheelZs[zIndex]);
                group.add(wheel);
                wheels.push({ mesh: wheel, radius: wheelRadius });
            }
        }

        scene.add(group);
        var bodyMaterials = body.material instanceof Array ? body.material : [body.material];
        var baseColors = [];
        var baseVertices = [];
        var index;
        for (index = 0; index < bodyMaterials.length; index += 1) {
            baseColors.push(bodyMaterials[index].color.clone());
        }
        for (index = 0; index < body.geometry.vertices.length; index += 1) {
            baseVertices.push(body.geometry.vertices[index].clone());
        }
        var car = {
            state: state,
            group: group,
            body: body,
            bodyMaterials: bodyMaterials,
            baseColors: baseColors,
            baseVertices: baseVertices,
            wheels: wheels,
            wheelRadius: wheelRadius,
            hitCooldown: 0
        };
        syncCarVisual(car, 0);
        return car;
    }

    function removeParticle(index) {
        scene.remove(particles[index].mesh);
        particles.splice(index, 1);
    }

    function spawnParticles(x, z, impact) {
        var sparkCount = Math.min(10, 2 + Math.floor(impact / 4));
        var index;
        while (particles.length > 70) {
            removeParticle(0);
        }
        for (index = 0; index < sparkCount; index += 1) {
            var spark = new THREE.Mesh(sparkGeometry, sparkMaterial);
            spark.position.set(x, 1 + Math.random(), z);
            scene.add(spark);
            particles.push({
                mesh: spark,
                velocity: new THREE.Vector3((Math.random() - 0.5) * 8, 3 + Math.random() * 5, (Math.random() - 0.5) * 8),
                life: 0.35 + Math.random() * 0.35,
                maxLife: 0.7,
                spark: true
            });
        }
        for (index = 0; index < 3; index += 1) {
            var smoke = new THREE.Mesh(smokeGeometry, smokeMaterial);
            smoke.position.set(x, 1.4 + Math.random(), z);
            scene.add(smoke);
            particles.push({
                mesh: smoke,
                velocity: new THREE.Vector3((Math.random() - 0.5), 1.5 + Math.random(), (Math.random() - 0.5)),
                life: 0.8 + Math.random() * 0.6,
                maxLife: 1.4,
                spark: false
            });
        }
    }

    function updateParticles(dt) {
        var index;
        for (index = particles.length - 1; index >= 0; index -= 1) {
            var particle = particles[index];
            particle.life -= dt;
            if (particle.life <= 0) {
                removeParticle(index);
                continue;
            }
            particle.mesh.position.addScaledVector(particle.velocity, dt);
            if (particle.spark) {
                particle.velocity.y -= 9.8 * dt;
            }
            var ratio = Math.max(0.05, particle.life / particle.maxLife);
            var size = particle.spark ? ratio : 1 + (1 - ratio) * 1.8;
            particle.mesh.scale.set(size, size, size);
        }
    }

    function damageCar(car, amount, point) {
        var actual = Physics.applyDamage(car.state, amount);
        if (actual > 0) {
            deformCar(car, point, actual);
            updateCarDamageVisual(car);
        }
        return actual;
    }

    function handleCollision(collision, car, other) {
        if (!collision || collision.impact < 3 || car.hitCooldown > 0) {
            return;
        }
        var point = { x: collision.x, y: 1, z: collision.z };
        var amount = Math.max(0, collision.impact - 3) * car.state.spec.damageFactor;
        damageCar(car, amount, point);
        if (other) {
            var otherAmount = Math.max(0, collision.impact - 3) * other.state.spec.damageFactor;
            damageCar(other, otherAmount, point);
            other.hitCooldown = 0.35;
        }
        car.hitCooldown = 0.35;
        spawnParticles(collision.x, collision.z, collision.impact);
    }

    function repairActive() {
        var car = carVisuals[activeIndex];
        Physics.repairCar(car.state);
        restoreCarGeometry(car);
        updateHud();
    }

    function selectCar(index) {
        if (index < 0 || index >= carVisuals.length) {
            return;
        }
        if (carVisuals[activeIndex]) {
            carVisuals[activeIndex].state.speed = 0;
        }
        activeIndex = index;
        cameraOrbit = 0;
        var buttons = document.querySelectorAll('.car-button');
        var buttonIndex;
        for (buttonIndex = 0; buttonIndex < buttons.length; buttonIndex += 1) {
            if (buttonIndex === activeIndex) {
                buttons[buttonIndex].classList.add('active');
            } else {
                buttons[buttonIndex].classList.remove('active');
            }
        }
        updateHud();
    }

    function setGamepadStatus(text) {
        if (text !== lastGamepadStatus) {
            dom.gamepadStatus.textContent = text;
            lastGamepadStatus = text;
        }
    }

    function pollGamepad() {
        if (!navigator.getGamepads) {
            setGamepadStatus('Gamepad API недоступен');
            return;
        }
        var pads;
        try {
            pads = navigator.getGamepads();
        } catch (error) {
            setGamepadStatus('Джойкон: недоступен');
            return;
        }
        var pad = null;
        var index;
        for (index = 0; index < pads.length; index += 1) {
            if (pads[index]) {
                pad = pads[index];
                break;
            }
        }
        if (!pad) {
            padState.connected = false;
            padState.throttle = 0;
            padState.steer = 0;
            padState.camera = 0;
            padState.a = false;
            padState.b = false;
            setGamepadStatus('Джойкон: не обнаружен');
            return;
        }

        padState.connected = true;
        var axes = pad.axes || [];
        var buttons = pad.buttons || [];
        var xAxis = axes[0] || 0;
        var yAxis = axes[1] || 0;
        var cameraAxis = axes[2] || 0;
        padState.steer = Math.abs(xAxis) > 0.15 ? -xAxis : 0;
        padState.throttle = yAxis < -0.15 ? 1 : (yAxis > 0.15 ? -1 : 0);
        padState.camera = Math.abs(cameraAxis) > 0.15 ? cameraAxis : 0;
        padState.a = !!(buttons[0] && buttons[0].pressed);
        padState.b = !!(buttons[1] && buttons[1].pressed);
        var xPressed = !!(buttons[2] && buttons[2].pressed);
        var yPressed = !!(buttons[3] && buttons[3].pressed);
        var dpadLeft = !!(buttons[14] && buttons[14].pressed);
        var dpadRight = !!(buttons[15] && buttons[15].pressed);
        if (xPressed && !previousPad.x) {
            repairActive();
        }
        if (yPressed && !previousPad.y) {
            selectCar((activeIndex + 1) % carVisuals.length);
        }
        if (dpadLeft && !previousPad.left) {
            selectCar((activeIndex + carVisuals.length - 1) % carVisuals.length);
        }
        if (dpadRight && !previousPad.right) {
            selectCar((activeIndex + 1) % carVisuals.length);
        }
        previousPad.x = xPressed;
        previousPad.y = yPressed;
        previousPad.left = dpadLeft;
        previousPad.right = dpadRight;
        setGamepadStatus('Джойкон: ' + pad.id.substring(0, 32));
    }

    function readControls() {
        var gas = keys.w || keys.arrowup || touch.gas || padState.a || padState.throttle > 0;
        var brake = keys.s || keys.arrowdown || touch.brake || padState.b || padState.throttle < 0;
        var left = keys.a || keys.arrowleft || touch.left;
        var right = keys.d || keys.arrowright || touch.right;
        var steer = (left ? 1 : 0) - (right ? 1 : 0);
        if (padState.steer) {
            steer = padState.steer;
        }
        return { throttle: gas ? 1 : (brake ? -1 : 0), steer: steer };
    }

    function updateCamera(dt) {
        var state = carVisuals[activeIndex].state;
        cameraOrbit += padState.camera * dt * 1.8;
        var angle = state.heading + Math.PI + cameraOrbit;
        var distance = Math.max(9, state.spec.length * 1.8);
        var desired = new THREE.Vector3(
            state.x + Math.sin(angle) * distance,
            Math.max(5, state.spec.height * 2.5),
            state.z + Math.cos(angle) * distance
        );
        camera.position.lerp(desired, Math.min(1, dt * 5));
        camera.lookAt(new THREE.Vector3(state.x, 1, state.z));
    }

    function updateHud() {
        var state = carVisuals[activeIndex].state;
        var percent = Math.min(100, Math.round(state.damage / state.spec.durability * 100));
        dom.carInfo.textContent = state.spec.name + (state.wrecked ? ' — разбит' : '');
        dom.speed.textContent = Math.round(Math.abs(state.speed) * 3.6) + ' км/ч';
        dom.damageText.textContent = percent + '%';
        dom.damageFill.style.width = percent + '%';
        dom.damageFill.style.backgroundColor = percent > 65 ? '#ff7b72' : (percent > 30 ? '#ffc93c' : '#58d68d');
        dom.crashCount.textContent = 'Аварии: ' + state.crashes;
    }

    function update(dt) {
        var car = carVisuals[activeIndex];
        var state = car.state;
        car.hitCooldown = Math.max(0, car.hitCooldown - dt);
        var collision = Physics.stepCar(state, readControls(), dt);
        if (collision) {
            handleCollision(collision, car, null);
        }
        var index;
        for (index = 0; index < obstacles.length; index += 1) {
            collision = Physics.resolveStaticCollision(state, obstacles[index]);
            if (collision) {
                handleCollision(collision, car, null);
            }
        }
        for (index = 0; index < carVisuals.length; index += 1) {
            if (index === activeIndex) {
                continue;
            }
            var other = carVisuals[index];
            other.hitCooldown = Math.max(0, other.hitCooldown - dt);
            collision = Physics.resolveCarCollision(state, other.state);
            if (collision) {
                handleCollision(collision, car, other);
            }
        }
        state.x = Physics.clamp(state.x, -Physics.WORLD + 4, Physics.WORLD - 4);
        state.z = Physics.clamp(state.z, -Physics.WORLD + 4, Physics.WORLD - 4);
        syncCarVisual(car, dt);
        for (index = 0; index < carVisuals.length; index += 1) {
            if (index !== activeIndex) {
                syncCarVisual(carVisuals[index], 0);
            }
        }
        updateParticles(dt);
        updateCamera(dt);
    }

    function resize() {
        var width = window.innerWidth;
        var height = window.innerHeight;
        var scale = width < 900 ? 0.75 : 1;
        renderer.setSize(Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale)), false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
    }

    function bindHold(button, action) {
        function press(event) {
            event.preventDefault();
            touch[action] = true;
            button.classList.add('pressed');
            if (event.pointerId !== undefined && button.setPointerCapture) {
                try {
                    button.setPointerCapture(event.pointerId);
                } catch (error) {}
            }
        }
        function release(event) {
            event.preventDefault();
            touch[action] = false;
            button.classList.remove('pressed');
        }
        if (window.PointerEvent) {
            button.addEventListener('pointerdown', press, false);
            button.addEventListener('pointerup', release, false);
            button.addEventListener('pointercancel', release, false);
        } else {
            button.addEventListener('touchstart', press, false);
            button.addEventListener('touchend', release, false);
            button.addEventListener('touchcancel', release, false);
            button.addEventListener('mousedown', press, false);
            button.addEventListener('mouseup', release, false);
            button.addEventListener('mouseleave', release, false);
        }
    }

    function bindControls() {
        var holdButtons = document.querySelectorAll('[data-hold]');
        var index;
        for (index = 0; index < holdButtons.length; index += 1) {
            bindHold(holdButtons[index], holdButtons[index].getAttribute('data-hold'));
        }
        var carButtons = document.querySelectorAll('.car-button');
        for (index = 0; index < carButtons.length; index += 1) {
            carButtons[index].addEventListener('click', function (event) {
                selectCar(parseInt(event.currentTarget.getAttribute('data-car'), 10));
            }, false);
        }
        document.getElementById('repair-button').addEventListener('click', repairActive, false);
        document.addEventListener('contextmenu', function (event) { event.preventDefault(); }, false);
        document.addEventListener('keydown', function (event) {
            var key = event.key.toLowerCase();
            keys[key] = true;
            if (!event.repeat && (key === 'r' || (key >= '1' && key <= '4'))) {
                if (key === 'r') {
                    repairActive();
                } else {
                    selectCar(parseInt(key, 10) - 1);
                }
            }
            if (key.indexOf('arrow') === 0 || key === ' ') {
                event.preventDefault();
            }
        }, false);
        document.addEventListener('keyup', function (event) {
            keys[event.key.toLowerCase()] = false;
        }, false);
        window.addEventListener('resize', resize, false);
        document.addEventListener('visibilitychange', function () { lastFrame = 0; }, false);
    }

    function loop(now) {
        requestFrame(loop);
        if (now - lastFrame < 33) {
            return;
        }
        var dt = lastFrame ? Math.min(0.05, (now - lastFrame) / 1000) : 0.016;
        lastFrame = now;
        pollGamepad();
        update(dt);
        renderer.render(scene, camera);
        if (now - lastHud > 100) {
            updateHud();
            lastHud = now;
        }
    }

    function init() {
        if (!window.THREE || !THREE.CanvasRenderer || !Physics) {
            showError('Three.js или CanvasRenderer не загрузился.');
            return;
        }
        try {
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x87ceeb);
            camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 300);
            renderer = new THREE.CanvasRenderer({ canvas: canvas, antialias: false });
            renderer.sortObjects = false;
            renderer.sortElements = false;
            renderer.setPixelRatio(1);
            renderer.setClearColor(0x87ceeb, 1);
            sparkGeometry = new THREE.BoxGeometry(0.12, 0.12, 0.12);
            smokeGeometry = new THREE.SphereGeometry(0.35, 6, 4);
            sparkMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0xffd23c });
            smokeMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: 0x666666 });
            buildWorld();
            var spawns = [[-8, -8], [8, -8], [-8, 8], [8, 8]];
            var index;
            for (index = 0; index < Physics.CAR_SPECS.length; index += 1) {
                var state = Physics.createCarState(index, spawns[index][0], spawns[index][1], 0);
                carVisuals.push(createCarVisual(state));
            }
            bindControls();
            resize();
            selectCar(0);
            updateCamera(1);
            if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
                window.addEventListener('load', function () {
                    navigator.serviceWorker.register('./sw.js').catch(function () {});
                }, false);
            }
            requestFrame(loop);
        } catch (error) {
            showError(error.message || 'Неизвестная ошибка инициализации.');
        }
    }

    init();
}());
